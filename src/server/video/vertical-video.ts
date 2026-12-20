import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

import sharp from "sharp";

import { fitText } from "@/domain/graphic/composition";
import { type DubShot } from "@/server/audio/audio-studio";
import { FFMPEG } from "@/server/cinema/cinema-render";

const run = promisify(execFile);

// Fase 35 (Social Studio): a vertical video (9:16) with a voice track and
// burned-in subtitles. Subtitles are laid out inside the platforms' safe
// area — clear of the top bar, the caption and buttons at the bottom and
// the action column on the right — and each cue is checked to fit there.

export type SafeArea = Readonly<{
  top: number;
  bottom: number;
  left: number;
  right: number;
}>;
// Shares of the frame kept clear (common to Reels, Shorts and TikTok).
export const VERTICAL_SAFE_AREA: SafeArea = {
  top: 0.14,
  bottom: 0.2,
  left: 0.06,
  right: 0.14,
};

export function safeRect(
  width: number,
  height: number,
  safe: SafeArea = VERTICAL_SAFE_AREA,
) {
  return {
    x: Math.round(width * safe.left),
    y: Math.round(height * safe.top),
    width: Math.round(width * (1 - safe.left - safe.right)),
    height: Math.round(height * (1 - safe.top - safe.bottom)),
  };
}

export function subtitleLayout(text: string, width: number, height: number) {
  const area = safeRect(width, height);
  // The cue sits in the lower part of the safe area.
  const box = {
    x: area.x,
    y: area.y + area.height * 0.72,
    width: area.width,
    height: area.height * 0.28,
  };
  const block = fitText(text, box, {
    max: Math.round(width * 0.06),
    min: Math.round(width * 0.035),
    role: "sans",
    lineHeight: 1.25,
  });
  const textHeight = block.lines.length * block.lineHeight;
  const inside =
    block.fits &&
    block.y >= area.y &&
    block.y + textHeight <= area.y + area.height;
  return { block, area, inside, textHeight };
}

const escape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function subtitlePng(
  text: string,
  width: number,
  height: number,
  file: string,
) {
  const { block, textHeight } = subtitleLayout(text, width, height);
  const pad = Math.round(block.size * 0.35);
  const lines = block.lines
    .map(
      (line, i) =>
        `<text x="${block.x + block.width / 2}" y="${block.y + block.lineHeight * (i + 0.8)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${block.size}" fill="#FFFFFF">${escape(line)}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${block.x - pad}" y="${block.y - pad}" width="${block.width + pad * 2}" height="${textHeight + pad * 2}" rx="${pad}" fill="#000000" fill-opacity="0.6"/>${lines}</svg>`;
  await sharp(Buffer.from(svg)).png().toFile(file);
  return file;
}

// background: any video; voice: the spoken track (its timing follows the
// shots); cues: one subtitle per shot.
export async function renderVerticalVideo(input: {
  background: string;
  voice: string;
  cues: readonly DubShot[];
  output: string;
  dir: string;
  width?: number;
  height?: number;
  fps?: number;
  minSeconds?: number;
}) {
  const width = input.width ?? 1080;
  const height = input.height ?? 1920;
  const fps = input.fps ?? 30;
  // Never shorter than the voice, so the last words are not cut.
  const seconds = Math.max(
    input.minSeconds ?? 0,
    ...input.cues.map((cue) => cue.end),
  );
  const problems = input.cues
    .filter((cue) => !subtitleLayout(cue.line, width, height).inside)
    .map((cue) => cue.id);
  if (problems.length) return { ok: false as const, problems };
  const pngs = await Promise.all(
    input.cues.map((cue) =>
      subtitlePng(
        cue.line,
        width,
        height,
        join(input.dir, `sub-${cue.id}.png`),
      ),
    ),
  );
  const inputs = [
    "-stream_loop",
    "-1",
    "-i",
    input.background,
    "-i",
    input.voice,
    ...pngs.flatMap((png) => ["-i", png]),
  ];
  let chain = `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},fps=${fps},trim=duration=${seconds},setpts=PTS-STARTPTS[v0]`;
  input.cues.forEach((cue, i) => {
    chain += `;[v${i}][${i + 2}:v]overlay=0:0:enable='between(t,${cue.start + 0.1},${cue.end - 0.1})'[v${i + 1}]`;
  });
  await run(FFMPEG, [
    "-y",
    "-v",
    "error",
    ...inputs,
    "-filter_complex",
    `${chain};[1:a]apad,atrim=end=${seconds}[a]`,
    "-map",
    `[v${input.cues.length}]`,
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-t",
    String(seconds),
    input.output,
  ]);
  return { ok: true as const, output: input.output, seconds, width, height };
}

// Bounding box of near-white pixels (the subtitle text) in a frame.
export async function whiteBox(png: Buffer) {
  const { data, info } = await sharp(png)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < info.height; y += 1)
    for (let x = 0; x < info.width; x += 1) {
      const i = (y * info.width + x) * info.channels;
      if (data[i]! > 225 && data[i + 1]! > 225 && data[i + 2]! > 225) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  return maxX < 0 ? null : { minX, minY, maxX, maxY };
}
