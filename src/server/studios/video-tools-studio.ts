import "server-only";

import { join } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  titleCardHtml,
  titleCardIssues,
  type TitleCardFormat,
} from "@/domain/video-tools/title-card";
import { probe } from "@/server/cinema/cinema-render";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";
import { mediaPath } from "@/server/video/media-store";
import {
  autoclipShorts,
  breakDown,
  DELIVERY_PLATFORMS,
  deliveryCheck,
  renderTitleCard,
  type DeliveryPlatform,
} from "@/server/video-tools/video-tools";

import { recordRun, saveFileAsAsset, withScratch } from "./studio-runs";

// Studios › Video tools: the optional local tools of doc 64. Results are
// ActivityEvent rows (kind "studio.video-tools") and files are assets, as
// in the other studios, so nothing here needs a migration.

type Owner = { userId: string; projectId: string };
export const VIDEO_TOOLS_KIND = "video-tools";
const AUTOCLIP_MIN_SECONDS = 10;

type Check = { label: string; ok: boolean };
export type VideoToolsRun = {
  tool: "title-card" | "shorts" | "breakdown" | "delivery";
  checks: Check[];
  shots?: { id: string; start: number; end: number; kind: string }[];
  assetIds?: string[];
};

async function ownedVideo(prisma: PrismaClient, owner: Owner, id: string) {
  const asset = await prisma.asset.findFirst({
    where: {
      id,
      projectId: owner.projectId,
      project: { userId: owner.userId },
      mimeType: { startsWith: "video/" },
    },
  });
  if (!asset) throw new Error("Pick a video from this project.");
  return asset;
}

export async function titleCardRun(
  prisma: PrismaClient,
  owner: Owner,
  input: {
    title: string;
    subtitle: string;
    format: TitleCardFormat;
    seconds: number;
  },
) {
  const issues = titleCardIssues(input);
  if (issues.length) return { ok: false as const, message: issues.join(" ") };
  const brand = await loadBrandKit(prisma, owner);
  if (!brand) return { ok: false as const, message: "Project not found." };
  return withScratch(async (dir) => {
    const file = await renderTitleCard({
      html: titleCardHtml(brand.kit, input),
      dir,
      output: join(dir, "title-card.mp4"),
    });
    const info = await probe(file);
    const video = info.streams.find((s) => s.codec_type === "video");
    const seconds = Number(info.format.duration);
    const checks: Check[] = [
      {
        label: `${video?.width}×${video?.height}, ${seconds.toFixed(2)} s (asked ${input.seconds} s)`,
        ok: Math.abs(seconds - input.seconds) < 0.2,
      },
      {
        label: `Brand kit colours: background ${brand.kit.primary}, text ${brand.kit.surface}, rule ${brand.kit.accent}`,
        ok: true,
      },
    ];
    const saved = await saveFileAsAsset(prisma, {
      ...owner,
      file,
      fileName: "title-card.mp4",
      kind: "VIDEO",
    });
    if (!saved.ok) return { ok: false as const, message: saved.error.message };
    await recordRun(prisma, {
      ...owner,
      tool: VIDEO_TOOLS_KIND,
      subjectId: saved.value.id,
      summary: `Title card (HyperFrames): ${input.title.slice(0, 60)}`,
      metadata: {
        tool: "title-card",
        checks,
        assetIds: [saved.value.id],
      } satisfies VideoToolsRun,
    });
    return { ok: true as const };
  });
}

export async function shortsRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { videoId: string },
) {
  const source = await ownedVideo(prisma, owner, input.videoId);
  const sourceInfo = await probe(mediaPath(source.storagePath));
  const sourceSeconds = Number(sourceInfo.format.duration);
  // AutoClip needs speech to cut on, and refuses anything under 10 s.
  if (!(sourceSeconds >= AUTOCLIP_MIN_SECONDS))
    return {
      ok: false as const,
      message: `This video lasts ${sourceSeconds.toFixed(1)} s; AutoClip needs at least ${AUTOCLIP_MIN_SECONDS} s of speech to cut clips from.`,
    };
  if (!sourceInfo.streams.some((s) => s.codec_type === "audio"))
    return {
      ok: false as const,
      message:
        "This video has no sound; AutoClip finds the moments from what is said.",
    };
  return withScratch(async (dir) => {
    const result = await autoclipShorts({
      video: mediaPath(source.storagePath),
      name: `wcf-${source.id}`,
      dir,
    });
    if (!result.files.length)
      return {
        ok: false as const,
        message: "AutoClip found no moment worth a clip in this video.",
      };
    const checks: Check[] = [];
    const assetIds: string[] = [];
    for (const [index, file] of result.files.entries()) {
      const clip = result.clips[index];
      const info = await probe(file);
      const video = info.streams.find((s) => s.codec_type === "video");
      checks.push({
        label: `Clip ${index + 1}: ${video?.width}×${video?.height}, ${Number(info.format.duration).toFixed(1)} s${clip ? ` (from ${clip.start.toFixed(1)} s to ${clip.end.toFixed(1)} s of the source)` : ""}`,
        ok: video?.width === 1080 && video?.height === 1920,
      });
      const saved = await saveFileAsAsset(prisma, {
        ...owner,
        file,
        fileName: `short-${index + 1}.mp4`,
        kind: "VIDEO",
      });
      if (saved.ok) assetIds.push(saved.value.id);
    }
    await recordRun(prisma, {
      ...owner,
      tool: VIDEO_TOOLS_KIND,
      subjectId: assetIds[0] ?? null,
      summary:
        `Shorts (AutoClip): ${assetIds.length} from ${source.name}`.slice(
          0,
          300,
        ),
      metadata: { tool: "shorts", checks, assetIds } satisfies VideoToolsRun,
    });
    return { ok: true as const };
  });
}

export async function breakdownRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { videoId: string },
) {
  const source = await ownedVideo(prisma, owner, input.videoId);
  return withScratch(async (dir) => {
    const result = await breakDown({
      video: mediaPath(source.storagePath),
      dir,
    });
    const assetIds: string[] = [];
    if (result.storyboard) {
      const saved = await saveFileAsAsset(prisma, {
        ...owner,
        file: result.storyboard,
        fileName: "breakdown-storyboard.jpg",
        kind: "IMAGE",
      });
      if (saved.ok) assetIds.push(saved.value.id);
    }
    const covered = result.shots.reduce((sum, shot) => sum + shot.duration, 0);
    const checks: Check[] = [
      {
        label: `${result.shots.length} shots cover ${covered.toFixed(1)} of ${result.duration.toFixed(1)} s`,
        ok: Math.abs(covered - result.duration) < 0.5,
      },
      {
        label: `${result.verdict}${result.confidence !== null ? ` (confidence ${Math.round(result.confidence * 100)}%, from pixel statistics only)` : ""}`,
        ok: true,
      },
    ];
    await recordRun(prisma, {
      ...owner,
      tool: VIDEO_TOOLS_KIND,
      subjectId: assetIds[0] ?? null,
      summary:
        `Breakdown (REA Video): ${result.shots.length} shots in ${source.name}`.slice(
          0,
          300,
        ),
      metadata: {
        tool: "breakdown",
        checks,
        assetIds,
        shots: result.shots.map(({ id, start, end, kind }) => ({
          id,
          start,
          end,
          kind,
        })),
      } satisfies VideoToolsRun,
    });
    return { ok: true as const };
  });
}

export async function deliveryRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { videoId: string; platform: string },
) {
  if (!DELIVERY_PLATFORMS.includes(input.platform as DeliveryPlatform))
    return { ok: false as const, message: "Pick a platform." };
  const source = await ownedVideo(prisma, owner, input.videoId);
  const result = await deliveryCheck({
    video: mediaPath(source.storagePath),
    platform: input.platform as DeliveryPlatform,
  });
  const checks: Check[] = result.checks
    .filter((item) => item.status !== "SKIP" && item.status !== "INFO")
    .map((item) => ({
      label:
        `${item.status === "WARN" ? "Warning · " : ""}${item.label}${item.fix ? ` → ${item.fix}` : ""}`.slice(
          0,
          400,
        ),
      ok: item.status !== "FAIL",
    }));
  await recordRun(prisma, {
    ...owner,
    tool: VIDEO_TOOLS_KIND,
    subjectId: source.id,
    summary:
      `Delivery check (ffmpeg-skill) for ${input.platform}: ${result.ok ? "passes" : "does not pass"} · ${source.name}`.slice(
        0,
        300,
      ),
    metadata: {
      tool: "delivery",
      checks,
      assetIds: [source.id],
    } satisfies VideoToolsRun,
  });
  return { ok: true as const };
}
