// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { generateMusic, JOANA, synthesize } from "@/server/audio/audio-studio";
import { colourClip, frameAt, probe } from "@/server/cinema/cinema-render";

import {
  renderVerticalVideo,
  safeRect,
  subtitleLayout,
  whiteBox,
} from "./vertical-video";

const mac =
  process.platform === "darwin" &&
  execFileSync("say", ["-v", "?"], { encoding: "utf8" }).includes("Joana");

describe("vertical video (fase 35)", () => {
  it("refuses a cue that cannot fit in the safe area", () => {
    expect(subtitleLayout("Pão fresco todas as manhãs.", 540, 960).inside).toBe(
      true,
    );
    expect(subtitleLayout("palavra ".repeat(60), 540, 960).inside).toBe(false);
  });

  it("renders 9:16 with voice and subtitles inside the safe margins", async () => {
    const d = mkdtempSync(join(tmpdir(), "vertical-"));
    const [w, h] = [540, 960];
    await colourClip(join(d, "bg.mp4"), "0x336699", 60, 30, "1280x720");
    const cues = [
      { id: "c1", start: 0, end: 2.5, line: "Pão fresco todas as manhãs." },
      {
        id: "c2",
        start: 2.5,
        end: 5,
        line: "Fermentação lenta, vinte e quatro horas.",
      },
    ];
    const voice = mac
      ? (
          await synthesize(
            {
              ...JOANA,
              authorization: {
                grantedBy: "owner",
                grantedAt: "2026-12-20",
                scope: "tests",
              },
            },
            cues.map((c) => c.line).join(" "),
            join(d, "voice.wav"),
          )
        ).file
      : (await generateMusic(join(d, "voice.wav"), { seconds: 4 })).file;
    const result = await renderVerticalVideo({
      background: join(d, "bg.mp4"),
      voice,
      cues,
      output: join(d, "out.mp4"),
      dir: d,
      width: w,
      height: h,
      fps: 30,
    });
    if (!result.ok) throw new Error(result.problems.join());
    const info = await probe(result.output);
    const video = info.streams.find((s) => s.codec_type === "video")!;
    const audio = info.streams.find((s) => s.codec_type === "audio")!;
    expect([video.width, video.height]).toEqual([w, h]);
    expect(Math.abs(Number(info.format.duration) - 5)).toBeLessThan(0.1);
    expect(Number(audio.duration)).toBeGreaterThan(4.5);
    const area = safeRect(w, h);
    for (const frame of [30, 110]) {
      const box = await whiteBox(await frameAt(result.output, frame));
      expect(box).not.toBeNull();
      expect(box!.minX).toBeGreaterThanOrEqual(area.x);
      expect(box!.maxX).toBeLessThanOrEqual(area.x + area.width);
      expect(box!.minY).toBeGreaterThanOrEqual(area.y);
      expect(box!.maxY).toBeLessThanOrEqual(area.y + area.height);
    }
    // Between cues there is no subtitle.
    expect(await whiteBox(await frameAt(result.output, 75))).toBeNull();
  }, 180_000);
});
