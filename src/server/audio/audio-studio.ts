import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import { FFMPEG, FFPROBE } from "@/server/cinema/cinema-render";

const run = promisify(execFile);
const RATE = 48000;

// --- Fase 25 (Voice Studio): local text-to-speech with an authorised
// voice only. Runtime: the macOS voice "Joana" (pt-PT) through `say`, on
// this computer. Whether system voices may be used in client work is the
// owner's call (D-4); the authorisation record is required either way. ---

export type VoiceProfile = Readonly<{
  id: string;
  label: string;
  runtime: "macos-say";
  voice: string;
  locale: string;
  authorization: { grantedBy: string; grantedAt: string; scope: string } | null;
}>;

export class VoiceNotAuthorizedError extends Error {
  constructor(profile: VoiceProfile) {
    super(`The voice “${profile.label}” has no recorded authorisation.`);
  }
}

export const JOANA: Omit<VoiceProfile, "authorization"> = {
  id: "macos-joana",
  label: "Joana (pt-PT, macOS)",
  runtime: "macos-say",
  voice: "Joana",
  locale: "pt-PT",
};

export async function synthesize(
  profile: VoiceProfile,
  text: string,
  output: string,
  options: { rate?: number } = {},
) {
  if (!profile.authorization) throw new VoiceNotAuthorizedError(profile);
  if (process.platform !== "darwin")
    throw new Error("This voice runs on macOS only.");
  const aiff = `${output}.aiff`;
  await run("say", [
    "-v",
    profile.voice,
    ...(options.rate ? ["-r", String(options.rate)] : []),
    "-o",
    aiff,
    "--",
    text.slice(0, 5000),
  ]);
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-i",
    aiff,
    "-ar",
    String(RATE),
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    output,
  ]);
  return {
    file: output,
    seconds: await durationOf(output),
    voice: profile.id,
    authorization: profile.authorization,
  };
}

export async function durationOf(file: string) {
  const { stdout } = await run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    file,
  ]);
  return Number(stdout.trim());
}

// Transcribe with whisper.cpp when a model is configured (WHISPER_MODEL_PATH).
export async function transcribe(file: string, language = "pt") {
  const model = process.env.WHISPER_MODEL_PATH;
  if (!model) return null;
  const wav16 = `${file}.16k.wav`;
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-i",
    file,
    "-ar",
    "16000",
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    wav16,
  ]);
  const { stdout } = await run(
    process.env.WHISPER_CLI_PATH || "whisper-cli",
    ["-m", model, "-l", language, "-nt", "-np", "-f", wav16],
    { maxBuffer: 1 << 24 },
  );
  return stdout.replace(/\s+/g, " ").trim();
}

// --- Fase 26 (Music Studio): a procedural track — deterministic from a
// seed, made here, so its provenance is complete. Not an AI model. ---

const NOTES: Record<string, number> = {
  C: 261.63,
  D: 293.66,
  E: 329.63,
  F: 349.23,
  G: 392.0,
  A: 440.0,
  B: 493.88,
};
const PROGRESSIONS = [
  ["C", "G", "A", "F"],
  ["A", "F", "C", "G"],
  ["D", "G", "C", "A"],
];

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wavBytes(samples: Float32Array, rate = RATE) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1)
    data.writeInt16LE(
      Math.round(Math.max(-1, Math.min(1, samples[i]!)) * 32767),
      i * 2,
    );
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export type MusicProvenance = Readonly<{
  generator: "wcf-procedural-music";
  version: 1;
  seed: number;
  seconds: number;
  tempo: number;
  progression: readonly string[];
  sampleRate: number;
  sha256: string;
  createdAt: string;
}>;

export async function generateMusic(
  output: string,
  options: { seconds?: number; seed?: number; tempo?: number } = {},
) {
  const seconds = options.seconds ?? 15;
  const seed = options.seed ?? 1;
  const random = mulberry(seed);
  const tempo = options.tempo ?? 90 + Math.floor(random() * 30);
  const progression = PROGRESSIONS[Math.floor(random() * PROGRESSIONS.length)]!;
  const total = Math.round(seconds * RATE);
  const samples = new Float32Array(total);
  const beat = 60 / tempo;
  for (let i = 0; i < total; i += 1) {
    const t = i / RATE;
    const bar = Math.floor(t / (beat * 4)) % progression.length;
    const root = NOTES[progression[bar]!]! / 2;
    const pad =
      [1, 1.25, 1.5].reduce(
        (sum, ratio) => sum + Math.sin(2 * Math.PI * root * ratio * t),
        0,
      ) / 3;
    const beatPhase = (t % beat) / beat;
    const pluck =
      Math.sin(2 * Math.PI * root * 2 * t) * Math.exp(-beatPhase * 6);
    const fade = Math.min(1, t / 0.5, (seconds - t) / 0.8);
    samples[i] = (pad * 0.25 + pluck * 0.2) * fade;
  }
  const bytes = wavBytes(samples);
  await writeFile(output, bytes);
  const provenance: MusicProvenance = {
    generator: "wcf-procedural-music",
    version: 1,
    seed,
    seconds,
    tempo,
    progression,
    sampleRate: RATE,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    createdAt: new Date().toISOString(),
  };
  return { file: output, provenance };
}

// --- Fase 27 (Sound Design): mix effects over music without clipping. ---

export type Cue = Readonly<{ file: string; at: number; gainDb?: number }>;

export async function mixTracks(
  music: { file: string; gainDb?: number },
  cues: readonly Cue[],
  output: string,
  ceilingDb = -1,
) {
  const inputs = [music.file, ...cues.map((cue) => cue.file)].flatMap(
    (file) => ["-i", file],
  );
  const parts = [
    `[0:a]volume=${music.gainDb ?? 0}dB[m]`,
    ...cues.map(
      (cue, i) =>
        `[${i + 1}:a]volume=${cue.gainDb ?? 0}dB,adelay=${Math.round(cue.at * 1000)}:all=1[c${i}]`,
    ),
  ];
  const mix = `[m]${cues.map((_, i) => `[c${i}]`).join("")}amix=inputs=${cues.length + 1}:duration=first:normalize=0,alimiter=limit=${10 ** (ceilingDb / 20)}:level=disabled:attack=1:release=50[out]`;
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    ...inputs,
    "-filter_complex",
    `${parts.join(";")};${mix}`,
    "-map",
    "[out]",
    "-ar",
    String(RATE),
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    output,
  ]);
  return output;
}

export async function peakOf(file: string) {
  const { stdout } = await run(
    FFMPEG,
    ["-v", "error", "-i", file, "-ac", "1", "-f", "s16le", "-"],
    { encoding: "buffer", maxBuffer: 1 << 28 },
  );
  const pcm = stdout as Buffer;
  let peak = 0;
  let clipped = 0;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    const v = Math.abs(pcm.readInt16LE(i));
    if (v > peak) peak = v;
    if (v >= 32767) clipped += 1;
  }
  return {
    peak: peak / 32768,
    peakDb: 20 * Math.log10(Math.max(peak, 1) / 32768),
    clipped,
  };
}

// --- Fase 28 (Transcription & Dubbing): subtitles and a dub that stay
// inside each shot. A line that is too long is sped up (at most 1.3×);
// if it still does not fit it is flagged and left out of the dub. ---

export type DubShot = Readonly<{
  id: string;
  start: number;
  end: number;
  line: string;
}>;
export const MAX_TEMPO = 1.3;
const pad = (n: number, size = 2) => String(n).padStart(size, "0");
export const srtTime = (s: number) =>
  `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(Math.floor(s % 60))},${pad(Math.round((s % 1) * 1000), 3)}`;

export function subtitlesSrt(shots: readonly DubShot[], margin = 0.1) {
  return shots
    .filter((shot) => shot.line.trim())
    .map(
      (shot, index) =>
        `${index + 1}\n${srtTime(shot.start + margin)} --> ${srtTime(Math.max(shot.start + margin, shot.end - margin))}\n${shot.line.trim()}\n`,
    )
    .join("\n");
}

export async function dubShots(
  profile: VoiceProfile,
  shots: readonly DubShot[],
  dir: string,
  output: string,
) {
  const segments: {
    id: string;
    start: number;
    seconds: number;
    tempo: number;
    fits: boolean;
    file: string;
  }[] = [];
  for (const shot of shots) {
    const window = shot.end - shot.start - 0.2;
    const raw = join(dir, `${shot.id}.wav`);
    const spoken = await synthesize(profile, shot.line, raw);
    const tempo =
      spoken.seconds > window
        ? Math.min(MAX_TEMPO, spoken.seconds / window)
        : 1;
    let file = raw;
    if (tempo > 1) {
      file = join(dir, `${shot.id}.fit.wav`);
      await run(FFMPEG, [
        "-y",
        "-v",
        "error",
        "-i",
        raw,
        "-filter:a",
        `atempo=${tempo.toFixed(3)}`,
        "-c:a",
        "pcm_s16le",
        file,
      ]);
    }
    const seconds = await durationOf(file);
    segments.push({
      id: shot.id,
      start: shot.start + 0.1,
      seconds,
      tempo,
      fits: seconds <= window + 0.02,
      file,
    });
  }
  const placed = segments.filter((segment) => segment.fits);
  const total = Math.max(...shots.map((shot) => shot.end));
  const inputs = placed.flatMap((segment) => ["-i", segment.file]);
  const filter = placed.length
    ? `${placed.map((segment, i) => `[${i}:a]adelay=${Math.round(segment.start * 1000)}:all=1[d${i}]`).join(";")};${placed.map((_, i) => `[d${i}]`).join("")}amix=inputs=${placed.length}:normalize=0,apad,atrim=end=${total}[out]`
    : `anullsrc=r=${RATE}:cl=mono,atrim=end=${total}[out]`;
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    ...inputs,
    "-filter_complex",
    filter,
    "-map",
    "[out]",
    "-ar",
    String(RATE),
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    output,
  ]);
  return {
    output,
    segments,
    flagged: segments
      .filter((segment) => !segment.fits)
      .map((segment) => segment.id),
  };
}

export const readText = (file: string) => readFile(file, "utf8");
