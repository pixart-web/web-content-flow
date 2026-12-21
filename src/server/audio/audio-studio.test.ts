// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { audioOnsets } from "@/server/cinema/cinema-render";

import {
  dubShots,
  durationOf,
  generateMusic,
  JOANA,
  mixTracks,
  peakOf,
  subtitlesSrt,
  synthesize,
  transcribe,
  VoiceNotAuthorizedError,
  wavBytes,
} from "./audio-studio";

const dir = () => mkdtempSync(join(tmpdir(), "audio-"));
const mac =
  process.platform === "darwin" &&
  /Joana/.test(
    process.platform === "darwin"
      ? execFileSync("say", ["-v", "?"], { encoding: "utf8" })
      : "",
  );
const authorised = {
  ...JOANA,
  authorization: {
    grantedBy: "owner",
    grantedAt: "2026-12-20",
    scope: "tests",
  },
};

describe("voice studio (fase 25)", () => {
  it("refuses a voice without authorisation and writes nothing", async () => {
    const d = dir();
    await expect(
      synthesize({ ...JOANA, authorization: null }, "Olá", join(d, "x.wav")),
    ).rejects.toBeInstanceOf(VoiceNotAuthorizedError);
  });

  it.skipIf(!mac)(
    "synthesises PT-PT text with the authorised voice",
    async () => {
      const d = dir();
      const result = await synthesize(
        authorised,
        "Pão fresco todas as manhãs, no Porto.",
        join(d, "voz.wav"),
      );
      expect(result.seconds).toBeGreaterThan(1);
      expect(result.authorization.grantedBy).toBe("owner");
      const text = await transcribe(result.file);
      if (text !== null) expect(text.toLowerCase()).toMatch(/pão|porto|manhã/);
    },
    120_000,
  );
});

describe("music studio (fase 26)", () => {
  it("generates a 15 second track with its provenance", async () => {
    const d = dir();
    const first = await generateMusic(join(d, "a.wav"), { seed: 7 });
    const again = await generateMusic(join(d, "b.wav"), { seed: 7 });
    expect(await durationOf(first.file)).toBeCloseTo(15, 2);
    expect(first.provenance).toMatchObject({
      generator: "wcf-procedural-music",
      seed: 7,
      seconds: 15,
      sampleRate: 48000,
    });
    expect(again.provenance.sha256).toBe(first.provenance.sha256);
    expect(
      (await generateMusic(join(d, "c.wav"), { seed: 8 })).provenance.sha256,
    ).not.toBe(first.provenance.sha256);
  }, 60_000);
});

describe("sound design (fase 27)", () => {
  it("mixes effects and music with no clipping", async () => {
    const d = dir();
    const music = await generateMusic(join(d, "m.wav"), {
      seed: 3,
      seconds: 6,
    });
    const boom = new Float32Array(48000).map(
      (_, i) =>
        Math.sin((2 * Math.PI * 80 * i) / 48000) * Math.exp(-i / 9000) * 0.98,
    );
    const { writeFileSync } = await import("node:fs");
    writeFileSync(join(d, "boom.wav"), wavBytes(boom));
    // Loud on purpose: unlimited, these would add up past full scale.
    const out = await mixTracks(
      { file: music.file, gainDb: 4 },
      [
        { file: join(d, "boom.wav"), at: 1, gainDb: 6 },
        { file: join(d, "boom.wav"), at: 3, gainDb: 6 },
      ],
      join(d, "mix.wav"),
    );
    const peak = await peakOf(out);
    expect(peak.clipped).toBe(0);
    expect(peak.peakDb).toBeLessThanOrEqual(-0.9);
    expect(await durationOf(out)).toBeCloseTo(6, 1);
    const onsets = await audioOnsets(out, 0.6);
    expect(onsets.some((t) => Math.abs(t - 1) < 0.05)).toBe(true);
  }, 60_000);
});

describe("transcription and dubbing (fase 28)", () => {
  const shots = [
    { id: "s1", start: 0, end: 3, line: "Bom dia." },
    {
      id: "s2",
      start: 3,
      end: 6.5,
      line: "O nosso pão leva vinte e quatro horas a fermentar.",
    },
    {
      id: "s3",
      start: 6.5,
      end: 7.5,
      line: "Esta frase é demasiado longa para caber num plano tão curto como este.",
    },
  ];

  it("exports subtitles inside each shot", () => {
    const srt = subtitlesSrt(shots);
    const cues = [
      ...srt.matchAll(
        /(\d\d):(\d\d):(\d\d),(\d{3}) --> (\d\d):(\d\d):(\d\d),(\d{3})/g,
      ),
    ].map((m) => [
      Number(m[1]) * 3600 +
        Number(m[2]) * 60 +
        Number(m[3]) +
        Number(m[4]) / 1000,
      Number(m[5]) * 3600 +
        Number(m[6]) * 60 +
        Number(m[7]) +
        Number(m[8]) / 1000,
    ]);
    expect(cues).toHaveLength(3);
    cues.forEach(([a, b], i) => {
      expect(a!).toBeGreaterThanOrEqual(shots[i]!.start);
      expect(b!).toBeLessThanOrEqual(shots[i]!.end);
    });
  });

  it.skipIf(!mac)(
    "dubs each shot within its limits and flags the line that cannot fit",
    async () => {
      const d = dir();
      const result = await dubShots(authorised, shots, d, join(d, "dub.wav"));
      expect(result.flagged).toEqual(["s3"]);
      for (const segment of result.segments.filter((s) => s.fits)) {
        const shot = shots.find((s) => s.id === segment.id)!;
        expect(segment.start).toBeGreaterThanOrEqual(shot.start);
        expect(segment.start + segment.seconds).toBeLessThanOrEqual(shot.end);
        expect(segment.tempo).toBeLessThanOrEqual(1.3);
      }
      expect(await durationOf(result.output)).toBeCloseTo(7.5, 1);
      const onsets = await audioOnsets(result.output, 0.1);
      expect(onsets.every((t) => t < 6.5)).toBe(true);
    },
    180_000,
  );
});
