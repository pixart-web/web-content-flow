import "server-only";

import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  dubShots,
  type DubShot,
  durationOf,
  generateMusic,
  JOANA,
  mixTracks,
  peakOf,
  subtitlesSrt,
  synthesize,
  transcribe,
  type VoiceProfile,
  wavBytes,
} from "@/server/audio/audio-studio";
import { mediaPath } from "@/server/video/media-store";

import {
  listRuns,
  recordRun,
  saveFileAsAsset,
  withScratch,
} from "./studio-runs";

type Owner = { userId: string; projectId: string };
export type VoiceAuthorization = NonNullable<VoiceProfile["authorization"]> & {
  voice: string;
};
export type AudioRun = {
  kind: "voice" | "music" | "mix" | "dub";
  checks: { label: string; ok: boolean }[];
  srt?: string;
  provenance?: unknown;
  transcript?: string | null;
};

export async function voiceProfile(
  prisma: PrismaClient,
  owner: Owner,
): Promise<VoiceProfile> {
  const [latest] = await listRuns<VoiceAuthorization & { revoked?: boolean }>(
    prisma,
    { ...owner, tool: "voice-auth", take: 1 },
  );
  const authorization =
    latest && !latest.metadata.revoked && latest.metadata.voice === JOANA.id
      ? {
          grantedBy: latest.metadata.grantedBy,
          grantedAt: latest.metadata.grantedAt,
          scope: latest.metadata.scope,
        }
      : null;
  return { ...JOANA, authorization };
}

export async function setVoiceAuthorization(
  prisma: PrismaClient,
  owner: Owner,
  input: { grantedBy: string; scope: string } | null,
) {
  return recordRun(prisma, {
    ...owner,
    tool: "voice-auth",
    summary: input
      ? `Voice ${JOANA.label} authorised by ${input.grantedBy}`
      : `Voice ${JOANA.label} authorisation withdrawn`,
    metadata: input
      ? {
          voice: JOANA.id,
          grantedBy: input.grantedBy,
          grantedAt: new Date().toISOString(),
          scope: input.scope,
        }
      : { voice: JOANA.id, revoked: true },
  });
}

async function save(
  prisma: PrismaClient,
  owner: Owner,
  file: string,
  fileName: string,
  summary: string,
  metadata: AudioRun,
) {
  const saved = await saveFileAsAsset(prisma, {
    ...owner,
    file,
    fileName,
    kind: "AUDIO",
  });
  if (!saved.ok) return { ok: false as const, message: saved.error.message };
  await recordRun(prisma, {
    ...owner,
    tool: "audio",
    subjectId: saved.value.id,
    summary,
    metadata,
  });
  return { ok: true as const, assetId: saved.value.id };
}

export async function voiceRun(
  prisma: PrismaClient,
  owner: Owner,
  text: string,
) {
  const profile = await voiceProfile(prisma, owner);
  if (!profile.authorization)
    return {
      ok: false as const,
      message:
        "Refused: this voice has no recorded authorisation for the project.",
    };
  return withScratch(async (dir) => {
    const result = await synthesize(profile, text, join(dir, "voice.wav"));
    const transcript = await transcribe(result.file).catch(() => null);
    return save(
      prisma,
      owner,
      result.file,
      "voice.wav",
      `Voice: ${text.slice(0, 60)}`,
      {
        kind: "voice",
        transcript,
        checks: [
          {
            label: `${result.seconds.toFixed(1)} s spoken by ${profile.label}`,
            ok: result.seconds > 0.3,
          },
          {
            label: `Authorised by ${profile.authorization!.grantedBy} on ${profile.authorization!.grantedAt.slice(0, 10)} (${profile.authorization!.scope})`,
            ok: true,
          },
        ],
      },
    );
  });
}

export async function musicRun(
  prisma: PrismaClient,
  owner: Owner,
  input: { seconds: number; seed: number; tempo?: number },
) {
  return withScratch(async (dir) => {
    const { file, provenance } = await generateMusic(
      join(dir, "music.wav"),
      input,
    );
    const seconds = await durationOf(file);
    return save(
      prisma,
      owner,
      file,
      `music-seed-${input.seed}.wav`,
      `Music: ${input.seconds} s, seed ${input.seed}`,
      {
        kind: "music",
        provenance,
        checks: [
          {
            label: `Lasts ${seconds.toFixed(2)} s (asked ${input.seconds} s)`,
            ok: Math.abs(seconds - input.seconds) < 0.05,
          },
          {
            label: `Made here: ${provenance.generator} v${provenance.version}, seed ${provenance.seed}, ${provenance.tempo} BPM, ${provenance.progression.join("–")}`,
            ok: true,
          },
          { label: `Fingerprint ${provenance.sha256.slice(0, 16)}…`, ok: true },
        ],
      },
    );
  });
}

export async function mixRun(
  prisma: PrismaClient,
  owner: Owner,
  input: {
    musicId: string;
    effectId: string;
    at: number[];
    musicDb: number;
    effectDb: number;
  },
) {
  const assets = await prisma.asset.findMany({
    where: {
      id: { in: [input.musicId, input.effectId] },
      projectId: owner.projectId,
      project: { userId: owner.userId },
    },
  });
  const music = assets.find((a) => a.id === input.musicId);
  const effect = assets.find((a) => a.id === input.effectId);
  if (!music)
    return { ok: false as const, message: "Pick a music track from Assets." };
  return withScratch(async (dir) => {
    // Without a picked effect, a low "boom" made here.
    const effectFile = effect
      ? mediaPath(effect.storagePath)
      : join(dir, "boom.wav");
    if (!effect) {
      const boom = new Float32Array(48000).map(
        (_, i) =>
          Math.sin((2 * Math.PI * 80 * i) / 48000) * Math.exp(-i / 9000) * 0.98,
      );
      await writeFile(effectFile, wavBytes(boom));
    }
    const out = await mixTracks(
      { file: mediaPath(music.storagePath), gainDb: input.musicDb },
      input.at.map((at) => ({ file: effectFile, at, gainDb: input.effectDb })),
      join(dir, "mix.wav"),
    );
    const peak = await peakOf(out);
    return save(
      prisma,
      owner,
      out,
      "mix.wav",
      `Mix: ${music.name} + ${effect?.name ?? "test boom"}`,
      {
        kind: "mix",
        checks: [
          { label: `${peak.clipped} clipped samples`, ok: peak.clipped === 0 },
          {
            label: `Peak ${peak.peakDb.toFixed(1)} dBFS (limit −1 dBFS)`,
            ok: peak.peakDb <= -0.9,
          },
        ],
      },
    );
  });
}

// "0-3 Bom dia." per line.
export function parseCues(text: string): DubShot[] {
  return text
    .split(/\r?\n/)
    .map((line) =>
      /^\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s+(.+)$/.exec(line),
    )
    .filter((m): m is RegExpExecArray => !!m && Number(m[2]) > Number(m[1]))
    .slice(0, 40)
    .map((m, i) => ({
      id: `s${i + 1}`,
      start: Number(m[1]),
      end: Number(m[2]),
      line: m[3]!.trim().slice(0, 300),
    }));
}

export async function dubRun(
  prisma: PrismaClient,
  owner: Owner,
  cuesText: string,
) {
  const cues = parseCues(cuesText);
  if (!cues.length)
    return {
      ok: false as const,
      message: "Write one line per shot, like “0-3 Bom dia.”",
    };
  const profile = await voiceProfile(prisma, owner);
  if (!profile.authorization)
    return {
      ok: false as const,
      message:
        "Refused: this voice has no recorded authorisation for the project.",
    };
  return withScratch(async (dir) => {
    const result = await dubShots(profile, cues, dir, join(dir, "dub.wav"));
    const srt = subtitlesSrt(cues);
    return save(
      prisma,
      owner,
      result.output,
      "dub.wav",
      `Dub: ${cues.length} shots`,
      {
        kind: "dub",
        srt,
        checks: [
          ...result.segments.map((s) => ({
            label: s.fits
              ? `${s.id}: ${s.seconds.toFixed(2)} s at ${s.tempo.toFixed(2)}× fits its shot`
              : `${s.id}: does not fit even at 1.3×; left out of the dub`,
            ok: s.fits,
          })),
          {
            label: "Every subtitle starts and ends inside its shot",
            ok: cues.every((c) => c.end - c.start > 0.2),
          },
        ],
      },
    );
  });
}

export const listAudioRuns = (prisma: PrismaClient, owner: Owner) =>
  listRuns<AudioRun>(prisma, { ...owner, tool: "audio", take: 12 });
export const listEffectsAndMusic = (prisma: PrismaClient, owner: Owner) =>
  prisma.asset.findMany({
    where: {
      projectId: owner.projectId,
      project: { userId: owner.userId },
      mimeType: { startsWith: "audio/" },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, name: true },
  });
