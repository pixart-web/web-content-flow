import "server-only";

import { join } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  animatedMask,
  assembleShots,
  audioOnsets,
  clickTrack,
  colourCentroid,
  colourClip,
  frameAt,
  positionAt,
  probe,
  renderTitle,
} from "@/server/cinema/cinema-render";
import { estimateWidth } from "@/domain/graphic/composition";
import { mediaPath } from "@/server/video/media-store";

import { recordRun, saveFileAsAsset, withScratch } from "./studio-runs";

const FPS = 25;
type Owner = { userId: string; projectId: string };

async function assetFile(prisma: PrismaClient, owner: Owner, assetId: string) {
  const asset = await prisma.asset.findFirst({
    where: {
      id: assetId,
      projectId: owner.projectId,
      project: { userId: owner.userId },
    },
  });
  return asset ? mediaPath(asset.storagePath) : null;
}

const hex = (colour: string) =>
  [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];

// Fase 20. Without picked clips, three test colour clips are used. Without
// a picked track, a click track marks each cut, so sync can be measured.
export async function assembleRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { clips: string[]; seconds: number[]; audioId?: string },
) {
  return withScratch(async (dir) => {
    const shots: { file: string; frames: number }[] = [];
    for (let i = 0; i < 3; i += 1) {
      const frames = Math.round(
        Math.min(10, Math.max(0.4, input.seconds[i] ?? 1.5)) * FPS,
      );
      const picked = input.clips[i]
        ? await assetFile(prisma, owner, input.clips[i]!)
        : null;
      const file = picked ?? join(dir, `test-${i}.mp4`);
      if (!picked)
        await colourClip(
          file,
          ["0xC0392B", "0x1E8449", "0x1D4ED8"][i]!,
          frames + 5,
          FPS,
          "640x360",
        );
      shots.push({ file, frames });
    }
    const boundaries = shots.reduce<number[]>(
      (acc, shot, i) => [
        ...acc,
        i === 0 ? 0 : acc[i - 1]! + shots[i - 1]!.frames / FPS,
      ],
      [],
    );
    const total = shots.reduce((s, shot) => s + shot.frames, 0) / FPS;
    const pickedAudio = input.audioId
      ? await assetFile(prisma, owner, input.audioId)
      : null;
    const audio = pickedAudio ?? join(dir, "clicks.wav");
    if (!pickedAudio) await clickTrack(audio, boundaries, total + 1);
    const out = join(dir, "assembly.mp4");
    const { frames, seconds } = await assembleShots(shots, audio, out, FPS);
    const info = await probe(out);
    const videoFrames = Number(
      info.streams.find((s) => s.codec_type === "video")?.nb_frames ?? 0,
    );
    const audioSeconds = Number(
      info.streams.find((s) => s.codec_type === "audio")?.duration ?? 0,
    );
    const checks = [
      {
        label: `${videoFrames} of ${frames} frames written`,
        ok: videoFrames === frames,
      },
      {
        label: `Sound lasts ${audioSeconds.toFixed(2)} s for ${seconds.toFixed(2)} s of picture`,
        ok: Math.abs(audioSeconds - seconds) < 0.05,
      },
    ];
    if (!pickedAudio) {
      const onsets = await audioOnsets(out);
      const worst = Math.max(
        ...boundaries.map((b, i) => Math.abs((onsets[i] ?? 99) - b)),
      );
      checks.push({
        label: `Each cut's click lands within ${(worst * 1000).toFixed(0)} ms of its first frame`,
        ok: onsets.length === 3 && worst < 1 / FPS,
      });
    }
    const saved = await saveFileAsAsset(prisma, {
      ...owner,
      file: out,
      fileName: "assembly.mp4",
      kind: "VIDEO",
    });
    if (!saved.ok) return { ok: false as const, message: saved.error.message };
    await recordRun(prisma, {
      ...owner,
      tool: "cinema",
      subjectId: saved.value.id,
      summary: "Three shots assembled",
      metadata: { kind: "assembly", checks, boundaries },
    });
    return { ok: true as const };
  });
}

// Fase 21.
export async function maskRun(
  prisma: PrismaClient,
  owner: Owner,
  input: {
    videoId?: string;
    from: [number, number];
    to: [number, number];
    radius: number;
    colour: string;
  },
) {
  return withScratch(async (dir) => {
    const source = input.videoId
      ? await assetFile(prisma, owner, input.videoId)
      : null;
    const file = source ?? join(dir, "in.mp4");
    if (!source) await colourClip(file, "gray", 50, FPS, "640x360");
    const info = await probe(file);
    const frames = Math.min(
      250,
      Number(
        info.streams.find((s) => s.codec_type === "video")?.nb_frames ?? 50,
      ),
    );
    const seconds = Math.max(0.2, (frames - 1) / FPS);
    const out = join(dir, "mask.mp4");
    await animatedMask(file, out, {
      from: input.from,
      to: input.to,
      radius: input.radius,
      seconds,
      colour: input.colour,
    });
    const outFrames = Number(
      (await probe(out)).streams.find((s) => s.codec_type === "video")
        ?.nb_frames ?? frames,
    );
    const first = await colourCentroid(
      await frameAt(out, 0),
      hex(input.colour),
    );
    const last = await colourCentroid(
      await frameAt(out, outFrames - 1),
      hex(input.colour),
    );
    const checks = [
      {
        label: first
          ? `First frame: mask at ${(first.x * 100).toFixed(0)}%, ${(first.y * 100).toFixed(0)}% (asked ${input.from.map((v) => (v * 100).toFixed(0)).join("%, ")}%)`
          : "First frame: mask not found",
        ok:
          !!first &&
          Math.abs(first.x - input.from[0]) < 0.06 &&
          Math.abs(first.y - input.from[1]) < 0.06,
      },
      {
        label: last
          ? `Last frame: mask at ${(last.x * 100).toFixed(0)}%, ${(last.y * 100).toFixed(0)}% (asked ${input.to.map((v) => (v * 100).toFixed(0)).join("%, ")}%)`
          : "Last frame: mask not found",
        ok:
          !!last &&
          Math.abs(last.x - input.to[0]) < 0.06 &&
          Math.abs(last.y - input.to[1]) < 0.06,
      },
    ];
    const saved = await saveFileAsAsset(prisma, {
      ...owner,
      file: out,
      fileName: "animated-mask.mp4",
      kind: "VIDEO",
    });
    if (!saved.ok) return { ok: false as const, message: saved.error.message };
    await recordRun(prisma, {
      ...owner,
      tool: "cinema",
      subjectId: saved.value.id,
      summary: "Animated mask applied",
      metadata: { kind: "mask", checks },
    });
    return { ok: true as const };
  });
}

// Fase 22.
export async function titleRun(
  prisma: PrismaClient,
  owner: Owner,
  input: {
    text: string;
    keys: { frame: number; x: number; y: number; scale: number }[];
  },
) {
  return withScratch(async (dir) => {
    const frames = Math.max(...input.keys.map((k) => k.frame)) + 1;
    const out = join(dir, "title.mp4");
    await renderTitle(dir, out, input.text, input.keys, frames, FPS);
    const checks = [];
    // Same estimate as the brand compositions (wide on purpose).
    const width = 640;
    for (const key of input.keys) {
      const half =
        estimateWidth(input.text, 64 * key.scale, "sans") / 2 + 10 * key.scale;
      const inside = key.x * width - half >= 0 && key.x * width + half <= width;
      if (!inside)
        checks.push({
          label: `Frame ${key.frame}: the title runs off the frame at x ${(key.x * 100).toFixed(0)}% and scale ${key.scale}; move it in or make it smaller`,
          ok: false,
        });
    }
    for (const key of input.keys) {
      const at = positionAt(input.keys, key.frame);
      const face = await colourCentroid(
        await frameAt(out, key.frame),
        [0xfa, 0xcc, 0x15],
        70,
      );
      const side = await colourCentroid(
        await frameAt(out, key.frame),
        [0x92, 0x40, 0x0e],
        50,
      );
      checks.push({
        label: face
          ? `Frame ${key.frame}: title at ${(face.x * 100).toFixed(1)}%, ${(face.y * 100).toFixed(1)}% (keyframe ${(at.x * 100).toFixed(1)}%, ${(at.y * 100).toFixed(1)}%), depth ${side && side.x > face.x && side.y > face.y ? "visible" : "missing"}`
          : `Frame ${key.frame}: title not found`,
        ok:
          !!face &&
          !!side &&
          Math.abs(face.x - at.x) < 0.03 &&
          Math.abs(face.y - at.y) < 0.06 &&
          side.x > face.x &&
          side.y > face.y,
      });
    }
    const saved = await saveFileAsAsset(prisma, {
      ...owner,
      file: out,
      fileName: "title.mp4",
      kind: "VIDEO",
    });
    if (!saved.ok) return { ok: false as const, message: saved.error.message };
    await recordRun(prisma, {
      ...owner,
      tool: "cinema",
      subjectId: saved.value.id,
      summary: `Title “${input.text}” rendered`,
      metadata: { kind: "title", checks },
    });
    return { ok: true as const };
  });
}
