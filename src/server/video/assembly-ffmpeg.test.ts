import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { ffmpegArgs, toSrt } from "@/domain/video-render/assembly";

// Runs only where ffmpeg is installed (developer machines); CI skips it.
const ffmpeg = [
  "/opt/homebrew/bin/ffmpeg",
  "/usr/local/bin/ffmpeg",
  "/usr/bin/ffmpeg",
].find((path) => existsSync(path));
const ffprobe = ffmpeg?.replace(/ffmpeg$/, "ffprobe");
const dir = mkdtempSync(join(tmpdir(), "wcf-assembly-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!ffmpeg || !existsSync(ffprobe ?? ""))(
  "ffmpeg assembly",
  () => {
    it("joins clips of different sizes with soft subtitles and music", () => {
      const make = (name: string, size: string, seconds: number) => {
        const path = join(dir, name);
        execFileSync(ffmpeg!, [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-f",
          "lavfi",
          "-i",
          `testsrc=size=${size}:rate=24:duration=${seconds}`,
          "-pix_fmt",
          "yuv420p",
          path,
        ]);
        return path;
      };
      const a = make("a.mp4", "320x568", 1);
      const b = make("b.mp4", "640x360", 2);
      const music = join(dir, "tone.m4a");
      execFileSync(ffmpeg!, [
        "-hide_banner",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=440:duration=1",
        music,
      ]);
      const srt = join(dir, "cues.srt");
      writeFileSync(
        srt,
        toSrt([
          { start: 0, end: 1, text: "Olá, cidade" },
          { start: 1, end: 3, text: "Second clip" },
        ]),
      );
      const output = join(dir, "final.mp4");
      execFileSync(
        ffmpeg!,
        ffmpegArgs({
          clips: [a, b],
          width: 720,
          height: 1280,
          output,
          srtPath: srt,
          burnSubtitles: false,
          audioPath: music,
        }),
      );
      expect(statSync(output).size).toBeGreaterThan(1000);
      const probe = JSON.parse(
        execFileSync(ffprobe!, [
          "-v",
          "error",
          "-show_entries",
          "stream=codec_type,width,height:format=duration",
          "-of",
          "json",
          output,
        ]).toString(),
      ) as {
        streams: { codec_type: string; width?: number; height?: number }[];
        format: { duration: string };
      };
      const video = probe.streams.find(
        (stream) => stream.codec_type === "video",
      );
      expect(video).toMatchObject({ width: 720, height: 1280 });
      expect(probe.streams.map((stream) => stream.codec_type).sort()).toEqual([
        "audio",
        "subtitle",
        "video",
      ]);
      expect(Number(probe.format.duration)).toBeGreaterThan(2.8);
      expect(Number(probe.format.duration)).toBeLessThan(3.3);
    }, 60_000);
  },
);
