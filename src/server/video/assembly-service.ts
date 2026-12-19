import "server-only";

import { execFile } from "node:child_process";
import { access, mkdir, rm, stat, writeFile } from "node:fs/promises";
import { constants } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  assemblyPlan,
  ffmpegArgs,
  sizeFor,
  subtitleCues,
  toSrt,
} from "@/domain/video-render/assembly";
import { clipPromptsFor } from "@/domain/video-render/render-prompts";
import type { Result } from "@/lib/result/result";
import { isUniqueViolation } from "@/server/services/job-idempotency";

import { mediaPath } from "./media-store";
import { runningAssemblies } from "./video-render-service";

const run = promisify(execFile);
const CANDIDATES = [
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
];

let cached: { path: string; burn: boolean } | null | undefined;

/** ffmpeg on this computer (FFMPEG_PATH, Homebrew or the system), and
 * whether it can burn subtitles (built with libass). Never downloaded. */
export async function findFfmpeg() {
  if (cached !== undefined) return cached;
  const configured = process.env.FFMPEG_PATH?.trim();
  for (const candidate of [configured, ...CANDIDATES].filter(
    Boolean,
  ) as string[]) {
    try {
      await access(candidate, constants.X_OK);
      const filters = await run(candidate, ["-hide_banner", "-filters"], {
        timeout: 15_000,
      }).catch(() => ({ stdout: "" }));
      cached = {
        path: candidate,
        burn: /\ssubtitles\s/.test(String(filters.stdout)),
      };
      return cached;
    } catch {
      // try the next one
    }
  }
  cached = null;
  return cached;
}

type AssemblyError = {
  code: "NOT_FOUND" | "UNAVAILABLE" | "VALIDATION";
  message: string;
};

export async function assembleFinalVideo(
  prisma: PrismaClient,
  input: {
    userId: string;
    itemId: string;
    subtitles: boolean;
    audioAssetId?: string | undefined;
    // From the submitted form: the same request twice makes one assembly.
    requestId?: string | undefined;
  },
): Promise<Result<{ id: string; missing: string[] }, AssemblyError>> {
  const ffmpeg = await findFfmpeg();
  if (!ffmpeg)
    return {
      ok: false,
      error: {
        code: "UNAVAILABLE",
        message:
          "ffmpeg is not installed on this computer. Install it (for example with Homebrew: brew install ffmpeg) and try again.",
      },
    };
  const item = await prisma.contentItem.findFirst({
    where: {
      id: input.itemId,
      module: "VIDEO",
      project: { userId: input.userId },
    },
    include: { currentVersion: true },
  });
  if (!item?.currentVersion)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This video no longer exists." },
    };
  const idempotencyKey = input.requestId ? `assembly:${input.requestId}` : null;
  const repeated = async () =>
    idempotencyKey
      ? prisma.videoRender.findUnique({
          where: {
            projectId_idempotencyKey: {
              projectId: item.projectId,
              idempotencyKey,
            },
          },
          select: { id: true },
        })
      : null;
  const earlier = await repeated();
  if (earlier) return { ok: true, value: { id: earlier.id, missing: [] } };
  const renders = await prisma.videoRender.findMany({
    where: { contentItemId: item.id },
  });
  if (
    renders.some(
      (render) =>
        render.provider === "ffmpeg" &&
        ["QUEUED", "RUNNING"].includes(render.status),
    )
  )
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "A final video is already being assembled.",
      },
    };
  const clips = clipPromptsFor(item.currentVersion.snapshot);
  const { planned, missing } = assemblyPlan(clips, renders);
  if (planned.length === 0)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Render at least one clip first." },
    };
  const audio = input.audioAssetId
    ? await prisma.asset.findFirst({
        where: {
          id: input.audioAssetId,
          projectId: item.projectId,
          mimeType: { startsWith: "audio/" },
        },
      })
    : null;
  if (input.audioAssetId && !audio)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Choose an audio file from this project's assets.",
      },
    };
  const cues = input.subtitles
    ? subtitleCues(item.currentVersion.snapshot, planned)
    : [];
  let render: { id: string };
  try {
    render = await prisma.videoRender.create({
      data: {
        idempotencyKey,
        projectId: item.projectId,
        contentItemId: item.id,
        actorUserId: input.userId,
        provider: "ffmpeg",
        model: "assembly",
        label: "Final video",
        prompt: `Assembled from ${planned.length} clip(s)${missing.length ? `; missing: ${missing.join(", ")}` : ""}`,
        params: {
          clipKey: "final",
          renderIds: planned.map((clip) => clip.renderId),
          durationSeconds: planned.reduce(
            (sum, clip) => sum + clip.durationSeconds,
            0,
          ),
          ratio: planned[0]!.ratio,
          subtitles: cues.length > 0,
          burned: cues.length > 0 && ffmpeg.burn,
          audioAssetId: audio?.id ?? null,
        },
        status: "RUNNING",
        estimatedCostUsd: 0,
      },
      select: { id: true },
    });
  } catch (error) {
    const existing = isUniqueViolation(error) ? await repeated() : null;
    if (!existing) throw error;
    return { ok: true, value: { id: existing.id, missing: [] } };
  }
  void runAssembly(prisma, {
    id: render.id,
    projectId: item.projectId,
    ffmpeg,
    clips: planned.map((clip) => mediaPath(clip.outputFile)),
    size: sizeFor(planned[0]!.ratio),
    srt: cues.length ? toSrt(cues) : null,
    audioPath: audio ? mediaPath(audio.storagePath) : undefined,
  });
  return { ok: true, value: { id: render.id, missing } };
}

async function runAssembly(
  prisma: PrismaClient,
  input: {
    id: string;
    projectId: string;
    ffmpeg: { path: string; burn: boolean };
    clips: string[];
    size: [number, number];
    srt: string | null;
    audioPath?: string | undefined;
  },
) {
  runningAssemblies.add(input.id);
  const relative = `renders/${input.projectId}/${input.id}.mp4`;
  const output = mediaPath(relative);
  const srtPath = input.srt ? join(tmpdir(), `wcf-${input.id}.srt`) : undefined;
  try {
    await mkdir(dirname(output), { recursive: true });
    if (srtPath) await writeFile(srtPath, input.srt!, "utf8");
    await run(
      input.ffmpeg.path,
      ffmpegArgs({
        clips: input.clips,
        width: input.size[0],
        height: input.size[1],
        output,
        srtPath,
        burnSubtitles: input.ffmpeg.burn,
        audioPath: input.audioPath,
      }),
      { timeout: 30 * 60_000, maxBuffer: 4_000_000 },
    );
    const info = await stat(output);
    // A cancelled assembly keeps its status; the file is removed.
    const { count } = await prisma.videoRender.updateMany({
      where: { id: input.id, status: "RUNNING" },
      data: {
        status: "SUCCEEDED",
        outputFile: relative,
        outputBytes: info.size,
        completedAt: new Date(),
      },
    });
    if (count === 0) await rm(output, { force: true });
  } catch (error) {
    const detail =
      (error as { stderr?: string }).stderr
        ?.trim()
        .split("\n")
        .slice(-3)
        .join(" ") ||
      (error instanceof Error ? error.message : "ffmpeg failed.");
    await rm(output, { force: true }).catch(() => undefined);
    await prisma.videoRender
      .updateMany({
        where: { id: input.id, status: "RUNNING" },
        data: {
          status: "FAILED",
          errorMessage: `Assembly failed: ${detail}`.slice(0, 1000),
          completedAt: new Date(),
        },
      })
      .catch(() => undefined);
  } finally {
    runningAssemblies.delete(input.id);
    if (srtPath) await rm(srtPath, { force: true }).catch(() => undefined);
  }
}
