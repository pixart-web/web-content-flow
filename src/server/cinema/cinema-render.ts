import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import sharp from "sharp";

// Fases 20 a 22 with the local ffmpeg: assemble shots with audio that stays
// on the frame grid, an animated mask, and a title with depth that moves
// on keyframes. Each result is checked by reading frames back.

const run = promisify(execFile);
// A server started from the desktop or a launcher may not have Homebrew on
// its PATH, so the usual install locations are tried too.
const binary = (env: string | undefined, name: string) =>
  env ||
  ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]
    .map((dir) => `${dir}/${name}`)
    .find((path) => existsSync(path)) ||
  name;
export const FFMPEG = binary(process.env.FFMPEG_PATH, "ffmpeg");
export const FFPROBE = binary(process.env.FFPROBE_PATH, "ffprobe");

export async function probe(file: string) {
  const { stdout } = await run(FFPROBE, [
    "-v",
    "error",
    "-show_entries",
    "stream=codec_type,nb_frames,duration,r_frame_rate,sample_rate,width,height:format=duration",
    "-of",
    "json",
    file,
  ]);
  return JSON.parse(stdout) as {
    streams: {
      codec_type: string;
      nb_frames?: string;
      duration?: string;
      r_frame_rate?: string;
      sample_rate?: string;
      width?: number;
      height?: number;
    }[];
    format: { duration: string };
  };
}

// --- Fase 20: assemble shots with synchronised audio. ---

export type Shot = { file: string; frames: number };

// Concatenates shots (re-encoded to one fps) and lays the audio from 0.
// The audio is cut or padded to the exact video length.
export async function assembleShots(
  shots: readonly Shot[],
  audio: string,
  output: string,
  fps = 25,
) {
  const inputs = shots.flatMap((shot) => ["-i", shot.file]);
  const chain = shots
    .map(
      (shot, index) =>
        `[${index}:v]fps=${fps},trim=end_frame=${shot.frames},setpts=PTS-STARTPTS,format=yuv420p[v${index}]`,
    )
    .join(";");
  const concat = `${shots.map((_, index) => `[v${index}]`).join("")}concat=n=${shots.length}:v=1:a=0[v]`;
  const frames = shots.reduce((sum, shot) => sum + shot.frames, 0);
  const seconds = frames / fps;
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    ...inputs,
    "-i",
    audio,
    "-filter_complex",
    `${chain};${concat};[${shots.length}:a]apad,atrim=end=${seconds},asetpts=PTS-STARTPTS[a]`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-r",
    String(fps),
    output,
  ]);
  return { frames, seconds };
}

// Test material: a solid-colour clip and a click track with a click at
// each shot boundary.
export async function colourClip(
  file: string,
  colour: string,
  frames: number,
  fps = 25,
  size = "320x240",
) {
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    `color=c=${colour}:s=${size}:r=${fps}:d=${frames / fps}`,
    "-frames:v",
    String(frames),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    file,
  ]);
}

export async function clickTrack(
  file: string,
  clicksAt: readonly number[],
  seconds: number,
) {
  const expr =
    clicksAt.map((t) => `between(t,${t},${t + 0.02})`).join("+") || "0";
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    `aevalsrc='(${expr})*sin(2*PI*1000*t)':s=48000:d=${seconds}`,
    "-c:a",
    "pcm_s16le",
    file,
  ]);
}

// Times (s) where the audio jumps from silence to sound.
export async function audioOnsets(file: string, threshold = 0.2) {
  const { stdout } = await run(
    FFMPEG,
    [
      "-v",
      "error",
      "-i",
      file,
      "-map",
      "0:a",
      "-ac",
      "1",
      "-ar",
      "48000",
      "-f",
      "s16le",
      "-",
    ],
    { encoding: "buffer", maxBuffer: 1 << 28 },
  );
  const pcm = stdout as Buffer;
  const onsets: number[] = [];
  let quietFor = 48000;
  for (let i = 0; i + 1 < pcm.length; i += 2) {
    const sample = Math.abs(pcm.readInt16LE(i)) / 32768;
    if (sample > threshold) {
      if (quietFor > 4800) onsets.push(i / 2 / 48000);
      quietFor = 0;
    } else quietFor += 1;
  }
  return onsets;
}

// Average colour of a frame (0-based), read back from the file.
export async function frameAt(file: string, frame: number) {
  // Picked by frame number, not by seeking, so the last frame is exact.
  const { stdout } = await run(
    FFMPEG,
    [
      "-v",
      "error",
      "-i",
      file,
      "-vf",
      `select=eq(n\\,${frame})`,
      "-fps_mode",
      "passthrough",
      "-frames:v",
      "1",
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-",
    ],
    { encoding: "buffer", maxBuffer: 1 << 26 },
  );
  return stdout as Buffer;
}

export async function meanColour(png: Buffer) {
  const { channels } = await sharp(png).stats();
  return channels.slice(0, 3).map((c) => Math.round(c.mean));
}

// --- Fase 21: animated mask. A blurred (or tinted) ellipse moves from
// `from` to `to` (fractions of the frame) over the clip. ---

export async function animatedMask(
  input: string,
  output: string,
  options: {
    from: [number, number];
    to: [number, number];
    radius: number;
    seconds: number;
    colour?: string;
  },
) {
  const [fx, fy] = options.from;
  const [tx, ty] = options.to;
  const x = `(${fx}+(${tx}-${fx})*min(T/${options.seconds},1))*W`;
  const y = `(${fy}+(${ty}-${fy})*min(T/${options.seconds},1))*H`;
  const r = `${options.radius}*min(W,H)`;
  // geq draws the mask per pixel; inside it the tint colour is blended in.
  const [cr, cg, cb] = [1, 3, 5].map((i) =>
    parseInt((options.colour ?? "#FF00FF").slice(i, i + 2), 16),
  );
  const inside = `lte(hypot(X-${x},Y-${y}),${r})`;
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-i",
    input,
    "-vf",
    `format=rgb24,geq=r='if(${inside},${cr},r(X,Y))':g='if(${inside},${cg},g(X,Y))':b='if(${inside},${cb},b(X,Y))',format=yuv420p`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "12",
    output,
  ]);
}

// Centre of the pixels close to a colour, as fractions of the frame.
export async function colourCentroid(
  png: Buffer,
  colour: [number, number, number],
  tolerance = 60,
) {
  const { data, info } = await sharp(png)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let sx = 0,
    sy = 0,
    n = 0;
  for (let y = 0; y < info.height; y += 1)
    for (let x = 0; x < info.width; x += 1) {
      const i = (y * info.width + x) * info.channels;
      if (
        Math.hypot(
          data[i]! - colour[0],
          data[i + 1]! - colour[1],
          data[i + 2]! - colour[2],
        ) < tolerance
      ) {
        sx += x;
        sy += y;
        n += 1;
      }
    }
  return n
    ? {
        x: sx / n / info.width,
        y: sy / n / info.height,
        share: n / (info.width * info.height),
      }
    : null;
}

// --- Fase 22: a title with depth (stacked extrusion layers) moved by
// keyframes; positions are interpolated exactly in frames. ---

export type Keyframe = { frame: number; x: number; y: number; scale: number };

export function positionAt(keys: readonly Keyframe[], frame: number) {
  const sorted = [...keys].sort((a, b) => a.frame - b.frame);
  if (frame <= sorted[0]!.frame) return sorted[0]!;
  for (let i = 1; i < sorted.length; i += 1) {
    const a = sorted[i - 1]!;
    const b = sorted[i]!;
    if (frame <= b.frame) {
      const t = (frame - a.frame) / (b.frame - a.frame);
      const ease = t * t * (3 - 2 * t);
      return {
        frame,
        x: a.x + (b.x - a.x) * ease,
        y: a.y + (b.y - a.y) * ease,
        scale: a.scale + (b.scale - a.scale) * ease,
      };
    }
  }
  return sorted.at(-1)!;
}

export function titleFrameSvg(
  text: string,
  at: Keyframe,
  size: { width: number; height: number },
  colours = { face: "#FACC15", side: "#92400E", background: "#0F172A" },
) {
  const fontSize = 64 * at.scale;
  const depth = Math.round(10 * at.scale);
  const layers = Array.from(
    { length: depth },
    (_, i) =>
      `<text x="${at.x * size.width + depth - i}" y="${at.y * size.height + depth - i}" fill="${colours.side}">${text}</text>`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}"><rect width="100%" height="100%" fill="${colours.background}"/><g font-family="Helvetica, Arial, sans-serif" font-weight="800" font-size="${fontSize}" text-anchor="middle" dominant-baseline="middle">${layers}<text x="${at.x * size.width}" y="${at.y * size.height}" fill="${colours.face}">${text}</text></g></svg>`;
}

export async function renderTitle(
  dir: string,
  output: string,
  text: string,
  keys: readonly Keyframe[],
  frames: number,
  fps = 25,
  size = { width: 640, height: 360 },
) {
  for (let frame = 0; frame < frames; frame += 1)
    await sharp(Buffer.from(titleFrameSvg(text, positionAt(keys, frame), size)))
      .png()
      .toFile(join(dir, `f${String(frame).padStart(4, "0")}.png`));
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-framerate",
    String(fps),
    "-i",
    join(dir, "f%04d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "12",
    output,
  ]);
  return readFile(output).then((b) => b.length);
}
