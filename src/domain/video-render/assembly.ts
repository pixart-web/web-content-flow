import { VideoScriptSnapshotSchema } from "@/domain/video/video-schemas";

import type { ClipPrompt } from "./render-prompts";

// Final video: the rendered clips of a script joined in script order, with
// subtitles from the script and optional background music. Assembled with
// ffmpeg on this computer.

export type RenderRow = {
  id: string;
  status: string;
  provider: string;
  params: unknown;
  outputFile: string | null;
  createdAt: Date;
};

export type PlannedClip = {
  key: string;
  label: string;
  renderId: string;
  outputFile: string;
  durationSeconds: number;
  ratio: string;
};

/** The newest finished render of each clip, in script order. */
export function assemblyPlan(clips: ClipPrompt[], renders: RenderRow[]) {
  const planned: PlannedClip[] = [];
  const missing: string[] = [];
  for (const clip of clips) {
    const render = renders
      .filter((row) => {
        const params = row.params as { clipKey?: string } | null;
        return (
          row.provider !== "ffmpeg" &&
          row.status === "SUCCEEDED" &&
          row.outputFile &&
          params?.clipKey === clip.key
        );
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    if (!render) {
      missing.push(clip.label);
      continue;
    }
    const params = render.params as {
      durationSeconds?: number;
      ratio?: string;
    };
    planned.push({
      key: clip.key,
      label: clip.label,
      renderId: render.id,
      outputFile: render.outputFile!,
      durationSeconds: params.durationSeconds ?? clip.durationSeconds,
      ratio: params.ratio ?? "9:16",
    });
  }
  return { planned, missing };
}

const SIZES: Record<string, [number, number]> = {
  "9:16": [720, 1280],
  "16:9": [1280, 720],
  "1:1": [720, 720],
  "4:3": [960, 720],
  "3:4": [720, 960],
  "21:9": [1680, 720],
};
export const sizeFor = (ratio: string) => SIZES[ratio] ?? SIZES["9:16"]!;

export type Cue = { start: number; end: number; text: string };

/** One subtitle per clip, from the words said (or shown) in that part. */
export function subtitleCues(snapshot: unknown, planned: PlannedClip[]): Cue[] {
  const script = VideoScriptSnapshotSchema.safeParse(snapshot);
  if (!script.success) return [];
  const textFor = (key: string) => {
    if (key === "hook")
      return script.data.hook.spokenText ?? script.data.hook.onScreenText;
    if (key === "closing")
      return (
        script.data.closingCallToAction?.spokenText ??
        script.data.closingCallToAction?.onScreenText
      );
    const scene = script.data.scenes.find((item) => item.id === key);
    return scene?.spokenText ?? scene?.voiceOver ?? scene?.onScreenText;
  };
  const cues: Cue[] = [];
  let clock = 0;
  for (const clip of planned) {
    const text = textFor(clip.key)?.replace(/\s+/g, " ").trim();
    if (text)
      cues.push({ start: clock, end: clock + clip.durationSeconds, text });
    clock += clip.durationSeconds;
  }
  return cues;
}

const stamp = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rest).padStart(3, "0")}`;
};

/** SubRip text; long lines wrap at about 42 characters, two lines a cue. */
export function toSrt(cues: Cue[]) {
  return cues
    .map((cue, index) => {
      const words = cue.text.split(" ");
      const lines: string[] = [];
      let line = "";
      for (const word of words) {
        if ((line + " " + word).trim().length > 42 && line) {
          lines.push(line);
          line = word;
        } else line = `${line} ${word}`.trim();
      }
      if (line) lines.push(line);
      const text =
        lines.length > 2
          ? [
              lines.slice(0, Math.ceil(lines.length / 2)).join(" "),
              lines.slice(Math.ceil(lines.length / 2)).join(" "),
            ]
          : lines;
      return `${index + 1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${text.join("\n")}\n`;
    })
    .join("\n");
}

/** ffmpeg arguments: scale and pad every clip to one size, 30 fps, join them,
 * then add subtitles (burned in when the build has libass, otherwise as a
 * subtitle track) and music (looped/cut to the video length). */
export function ffmpegArgs(input: {
  clips: string[];
  width: number;
  height: number;
  output: string;
  srtPath?: string | undefined;
  burnSubtitles: boolean;
  audioPath?: string | undefined;
}) {
  const args = ["-hide_banner", "-loglevel", "error", "-y"];
  for (const clip of input.clips) args.push("-i", clip);
  const audioIndex = input.audioPath ? input.clips.length : -1;
  if (input.audioPath) args.push("-stream_loop", "-1", "-i", input.audioPath);
  const srtIndex =
    input.srtPath && !input.burnSubtitles
      ? input.clips.length + (input.audioPath ? 1 : 0)
      : -1;
  if (srtIndex >= 0) args.push("-i", input.srtPath!);
  const { width: w, height: h } = input;
  const parts = input.clips.map(
    (_, index) =>
      `[${index}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[v${index}]`,
  );
  const joined = `${input.clips.map((_, index) => `[v${index}]`).join("")}concat=n=${input.clips.length}:v=1:a=0[joined]`;
  const escaped = input.srtPath
    ?.replaceAll("\\", "\\\\\\\\")
    .replaceAll(":", "\\\\:")
    .replaceAll("'", "\\\\'");
  const final =
    input.srtPath && input.burnSubtitles
      ? `;[joined]subtitles='${escaped}':force_style='FontSize=16,Outline=2,MarginV=40'[out]`
      : "";
  args.push(
    "-filter_complex",
    [...parts, joined].join(";") + final,
    "-map",
    final ? "[out]" : "[joined]",
  );
  if (audioIndex >= 0)
    args.push(
      "-map",
      `${audioIndex}:a`,
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-shortest",
    );
  if (srtIndex >= 0) args.push("-map", `${srtIndex}:s`, "-c:s", "mov_text");
  args.push(
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "20",
    "-movflags",
    "+faststart",
    input.output,
  );
  return args;
}
