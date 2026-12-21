import "server-only";

import { join } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import { synthesize } from "@/server/audio/audio-studio";
import { colourClip, frameAt, probe } from "@/server/cinema/cinema-render";
import { mediaPath } from "@/server/video/media-store";
import {
  renderVerticalVideo,
  safeRect,
  subtitleLayout,
  whiteBox,
} from "@/server/video/vertical-video";

import { parseCues, voiceProfile } from "./audio-studio-service";
import { recordRun, saveFileAsAsset, withScratch } from "./studio-runs";

type Owner = { userId: string; projectId: string };
const [W, H, FPS] = [720, 1280, 30];

export async function verticalRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { cuesText: string; backgroundId?: string },
) {
  const cues = parseCues(input.cuesText);
  if (!cues.length)
    return {
      ok: false as const,
      message: "Write one line per subtitle, like “0-2.5 Pão fresco.”",
    };
  const outside = cues.filter((cue) => !subtitleLayout(cue.line, W, H).inside);
  if (outside.length)
    return {
      ok: false as const,
      message: `Too long for the safe area: ${outside.map((c) => `“${c.line.slice(0, 30)}…”`).join(", ")}. Shorten or split them.`,
    };
  const profile = await voiceProfile(prisma, owner);
  if (!profile.authorization)
    return {
      ok: false as const,
      message:
        "Refused: record the voice authorisation in Voice, music and sound first.",
    };
  return withScratch(async (dir) => {
    const picked = input.backgroundId
      ? await prisma.asset.findFirst({
          where: {
            id: input.backgroundId,
            projectId: owner.projectId,
            project: { userId: owner.userId },
          },
        })
      : null;
    const background = picked
      ? mediaPath(picked.storagePath)
      : join(dir, "bg.mp4");
    if (!picked) await colourClip(background, "0x336699", 60, FPS, "1280x720");
    const voice = await synthesize(
      profile,
      cues.map((c) => c.line).join(" "),
      join(dir, "voice.wav"),
    );
    const result = await renderVerticalVideo({
      background,
      voice: voice.file,
      cues,
      output: join(dir, "vertical.mp4"),
      dir,
      width: W,
      height: H,
      fps: FPS,
      minSeconds: Math.ceil(voice.seconds * 10) / 10 + 0.2,
    });
    if (!result.ok)
      return {
        ok: false as const,
        message: `Outside the safe area: ${result.problems.join(", ")}`,
      };
    const info = await probe(result.output);
    const video = info.streams.find((s) => s.codec_type === "video");
    const area = safeRect(W, H);
    const checks = [
      {
        label: `${video?.width}×${video?.height}, ${Number(info.format.duration).toFixed(2)} s`,
        ok: video?.width === W && video?.height === H,
      },
      {
        label: `Voice: ${voice.seconds.toFixed(1)} s, authorised by ${profile.authorization?.grantedBy ?? "—"}; the video lasts ${Number(info.format.duration).toFixed(1)} s, so no words are cut`,
        ok: Number(info.format.duration) >= voice.seconds - 0.05,
      },
    ];
    for (const cue of cues) {
      const frame = Math.floor(((cue.start + cue.end) / 2) * FPS);
      const box = await whiteBox(await frameAt(result.output, frame));
      const inside =
        !!box &&
        box.minX >= area.x &&
        box.maxX <= area.x + area.width &&
        box.minY >= area.y &&
        box.maxY <= area.y + area.height;
      checks.push({
        label: box
          ? `“${cue.line.slice(0, 40)}”: drawn at x ${box.minX}–${box.maxX}, y ${box.minY}–${box.maxY}; safe area x ${area.x}–${area.x + area.width}, y ${area.y}–${area.y + area.height}`
          : `“${cue.line.slice(0, 40)}”: subtitle not found in its frame`,
        ok: inside,
      });
    }
    const saved = await saveFileAsAsset(prisma, {
      ...owner,
      file: result.output,
      fileName: "vertical.mp4",
      kind: "VIDEO",
    });
    if (!saved.ok) return { ok: false as const, message: saved.error.message };
    await recordRun(prisma, {
      ...owner,
      tool: "vertical",
      subjectId: saved.value.id,
      summary: `Vertical video: ${cues.length} subtitles`,
      metadata: { checks },
    });
    return { ok: true as const };
  });
}
