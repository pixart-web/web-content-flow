// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { brandKitFromProfile } from "@/domain/graphic/brand-kit";
import { titleCardHtml } from "@/domain/video-tools/title-card";
import { frameAt, meanColour, probe } from "@/server/cinema/cinema-render";

import {
  breakDown,
  deliveryCheck,
  renderTitleCard,
  toolReady,
  toolStatus,
} from "./video-tools";

// Runs the real tools when VIDEO_TOOLS_DIR points at an install (doc 64);
// otherwise only the "not set up" behaviour is checked.
const installed = !!process.env.VIDEO_TOOLS_DIR;

describe("video tools", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "wcf-video-tools-"));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it.skipIf(installed)("reports every tool as not installed", async () => {
    expect(toolStatus().every((tool) => !tool.ready)).toBe(true);
    await expect(
      renderTitleCard({ html: "", dir, output: join(dir, "x.mp4") }),
    ).rejects.toThrow(/VIDEO_TOOLS_DIR/);
  });

  it.skipIf(!installed || !toolReady("hyperframes"))(
    "renders a title card whose title rises in and is readable",
    async () => {
      const kit = brandKitFromProfile({
        colorPalette: [{ hex: "#1D4ED8", role: "primary" }],
      });
      const output = await renderTitleCard({
        html: titleCardHtml(kit, {
          title: "Pão fresco",
          format: "square",
          seconds: 3,
        }),
        dir,
        output: join(dir, "card.mp4"),
      });
      const info = await probe(output);
      const video = info.streams.find((s) => s.codec_type === "video");
      expect([video?.width, video?.height]).toEqual([1080, 1080]);
      expect(Number(info.format.duration)).toBeCloseTo(3, 1);
      // The first frame is the plain blue background; by 1.5 s the white
      // title has risen into the middle band, so its mean red goes up.
      const band = async (frame: number) =>
        meanColour(
          await sharp(await frameAt(output, frame))
            .extract({ left: 140, top: 440, width: 800, height: 200 })
            .png()
            .toBuffer(),
        );
      const [firstRed] = await band(0);
      const [laterRed] = await band(45);
      expect(firstRed).toBeLessThan(40);
      expect(laterRed!).toBeGreaterThan(firstRed! + 20);
    },
    120_000,
  );

  it.skipIf(!installed || !toolReady("ffmpegSkill"))(
    "checks a silent title card against Shorts and says what is missing",
    async () => {
      const result = await deliveryCheck({
        video: join(dir, "card.mp4"),
        platform: "shorts",
      });
      expect(result.checks.length).toBeGreaterThan(5);
      const aspect = result.checks.find((c) => c.label.startsWith("aspect"));
      expect(aspect?.status).toBe("PASS");
    },
    120_000,
  );

  it.skipIf(!installed || !toolReady("rea"))(
    "breaks the title card down into one rendered shot",
    async () => {
      const result = await breakDown({ video: join(dir, "card.mp4"), dir });
      expect(result.shots.length).toBeGreaterThanOrEqual(1);
      expect(result.shots[0]!.start).toBe(0);
      expect(result.duration).toBeCloseTo(3, 0);
    },
    600_000,
  );
});
