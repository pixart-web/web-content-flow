// @vitest-environment node
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  animatedMask,
  assembleShots,
  audioOnsets,
  clickTrack,
  colourCentroid,
  colourClip,
  frameAt,
  meanColour,
  positionAt,
  probe,
  renderTitle,
} from "./cinema-render";

const dir = () => mkdtempSync(join(tmpdir(), "cinema-"));
const FPS = 25;

describe("cinema studio assembly (fase 20)", () => {
  it("assembles three shots with a test track that stays in sync", async () => {
    const d = dir();
    const shots = [
      { file: join(d, "a.mp4"), frames: 25, colour: "red" },
      { file: join(d, "b.mp4"), frames: 40, colour: "green" },
      { file: join(d, "c.mp4"), frames: 35, colour: "blue" },
    ];
    for (const shot of shots)
      await colourClip(shot.file, shot.colour, shot.frames + 10, FPS);
    const boundaries = [0, 25 / FPS, 65 / FPS];
    await clickTrack(join(d, "clicks.wav"), boundaries, 6);
    const out = join(d, "out.mp4");
    const { frames, seconds } = await assembleShots(
      shots,
      join(d, "clicks.wav"),
      out,
      FPS,
    );
    expect(frames).toBe(100);
    const info = await probe(out);
    const video = info.streams.find((s) => s.codec_type === "video")!;
    const audio = info.streams.find((s) => s.codec_type === "audio")!;
    expect(Number(video.nb_frames)).toBe(100);
    expect(Math.abs(Number(audio.duration) - seconds)).toBeLessThan(0.05);
    // Each click lands on its shot's first frame (within one frame).
    const onsets = await audioOnsets(out);
    expect(onsets).toHaveLength(3);
    onsets.forEach((t, i) =>
      expect(Math.abs(t - boundaries[i]!)).toBeLessThan(1 / FPS),
    );
    // And the picture changes exactly there.
    const [r] = await meanColour(await frameAt(out, 24));
    const [, g] = await meanColour(await frameAt(out, 25));
    const [, , b] = await meanColour(await frameAt(out, 65));
    expect(r).toBeGreaterThan(200);
    expect(g).toBeGreaterThan(100);
    expect(b).toBeGreaterThan(200);
  }, 120_000);
});

describe("visual effects (fase 21)", () => {
  it("applies an animated mask and the first and last frames show it moved", async () => {
    const d = dir();
    await colourClip(join(d, "in.mp4"), "gray", 50, FPS, "320x180");
    await animatedMask(join(d, "in.mp4"), join(d, "fx.mp4"), {
      from: [0.2, 0.5],
      to: [0.8, 0.5],
      radius: 0.15,
      seconds: 49 / FPS,
    });
    const first = await colourCentroid(
      await frameAt(join(d, "fx.mp4"), 0),
      [255, 0, 255],
    );
    const last = await colourCentroid(
      await frameAt(join(d, "fx.mp4"), 49),
      [255, 0, 255],
    );
    expect(first!.x).toBeCloseTo(0.2, 1);
    expect(last!.x).toBeCloseTo(0.8, 1);
    expect(Math.abs(first!.share - last!.share)).toBeLessThan(0.01);
  }, 120_000);
});

describe("motion graphics (fase 22)", () => {
  it("renders a title with depth and validates its position at three instants", async () => {
    const d = dir();
    const keys = [
      { frame: 0, x: 0.25, y: 0.5, scale: 0.8 },
      { frame: 24, x: 0.5, y: 0.4, scale: 1 },
      { frame: 49, x: 0.75, y: 0.5, scale: 1.2 },
    ];
    await renderTitle(d, join(d, "title.mp4"), "WCF", keys, 50, FPS);
    expect(positionAt(keys, 12).x).toBeCloseTo(0.375, 3);
    for (const frame of [0, 24, 49]) {
      const at = positionAt(keys, frame);
      const face = await colourCentroid(
        await frameAt(join(d, "title.mp4"), frame),
        [0xfa, 0xcc, 0x15],
        70,
      );
      const side = await colourCentroid(
        await frameAt(join(d, "title.mp4"), frame),
        [0x92, 0x40, 0x0e],
        50,
      );
      expect(Math.abs(face!.x - at.x)).toBeLessThan(0.03);
      expect(Math.abs(face!.y - at.y)).toBeLessThan(0.06);
      // Depth: the extrusion sits below and to the right of the face.
      expect(side!.x).toBeGreaterThan(face!.x);
      expect(side!.y).toBeGreaterThan(face!.y);
    }
  }, 120_000);
});
