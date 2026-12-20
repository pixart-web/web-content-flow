import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  adjust,
  applyMasked,
  autoProductMask,
  decodeImage,
  encodePng,
  maskCoverage,
  placeGarment,
  rasterMask,
  regionHash,
  replaceBackground,
} from "./image-ops";

const W = 120;
const H = 80;
// A gradient photo stand-in, and a "product" (red circle) on a flat
// light background.
async function gradient() {
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1) {
      const i = (y * W + x) * 4;
      data[i] = (x * 2) % 256;
      data[i + 1] = (y * 3) % 256;
      data[i + 2] = ((x >> 2) + (y >> 2)) % 2 ? 200 : 40;
      data[i + 3] = 255;
    }
  return decodeImage(await encodePng({ data, width: W, height: H }));
}
async function product() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#F4F4F4"/><circle cx="60" cy="40" r="22" fill="#C81E1E"/><rect x="52" y="34" width="16" height="12" fill="#1E3A8A"/></svg>`;
  return decodeImage(await sharp(Buffer.from(svg)).png().toBuffer());
}

describe("mask editing (fase 13)", () => {
  it("changes only the pixels inside the mask", async () => {
    const image = await gradient();
    const mask = await rasterMask(
      [{ type: "ellipse", cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.3 }],
      W,
      H,
    );
    expect(maskCoverage(mask)).toBeGreaterThan(0.1);
    const outside = Uint8Array.from(mask, (v) => (v === 255 ? 0 : 255));
    for (const operation of [
      { type: "fill", colour: "#00FF00" },
      { type: "blur", sigma: 4 },
      { type: "desaturate" },
      { type: "brighten", amount: 0.3 },
    ] as const) {
      const edited = await applyMasked(image, mask, operation);
      expect(regionHash(edited, outside)).toBe(regionHash(image, outside));
      expect(regionHash(edited, mask)).not.toBe(regionHash(image, mask));
    }
    const inverted = await rasterMask(
      [{ type: "rect", x: 0, y: 0, width: 0.5, height: 1 }],
      W,
      H,
      { invert: true },
    );
    expect(inverted[0]).toBe(0);
    expect(inverted[W - 1]).toBe(255);
  });

  it("round-trips losslessly through PNG", async () => {
    const image = await gradient();
    const again = await decodeImage(await encodePng(image));
    expect(Buffer.compare(again.data, image.data)).toBe(0);
  });
});

describe("batch adjustments (fase 14)", () => {
  it("adjusts pixels without touching the input buffer", async () => {
    const image = await gradient();
    const before = Buffer.from(image.data);
    const warmer = adjust(image, {
      warmth: 0.5,
      contrast: 0.2,
      saturation: 0.3,
      brightness: 0.05,
    });
    expect(Buffer.compare(image.data, before)).toBe(0);
    expect(Buffer.compare(warmer.data, before)).not.toBe(0);
    expect(Buffer.compare(adjust(image, {}).data, before)).toBe(0);
  });
});

describe("background swap (fase 15)", () => {
  it("replaces the background and keeps the protected product area intact", async () => {
    const image = await product();
    const mask = autoProductMask(image);
    expect(maskCoverage(mask)).toBeGreaterThan(0.1);
    expect(maskCoverage(mask)).toBeLessThan(0.3);
    const swapped = await replaceBackground(image, mask, { colour: "#0EA5E9" });
    expect(regionHash(swapped, mask)).toBe(regionHash(image, mask));
    expect(Array.from(swapped.data.subarray(0, 4))).toEqual([
      0x0e, 0xa5, 0xe9, 255,
    ]);
    const scenery = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#22C55E" },
    })
      .png()
      .toBuffer();
    const onScene = await replaceBackground(image, mask, { image: scenery });
    expect(regionHash(onScene, mask)).toBe(regionHash(image, mask));
    expect(regionHash(await decodeImage(await encodePng(onScene)), mask)).toBe(
      regionHash(image, mask),
    );
  });

  it("uses the alpha channel of a cut-out", async () => {
    const cutout = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([
        {
          input: await sharp({
            create: {
              width: 20,
              height: 20,
              channels: 4,
              background: "#FF0000",
            },
          })
            .png()
            .toBuffer(),
          left: 10,
          top: 10,
        },
      ])
      .png()
      .toBuffer();
    const mask = autoProductMask(await decodeImage(cutout));
    expect(maskCoverage(mask)).toBeCloseTo(0.25, 2);
  });
});

describe("virtual try-on placement (fase 16)", () => {
  it("places two garments and flags the one that is deformed", async () => {
    const person = await gradient();
    const shirt = await sharp({
      create: { width: 60, height: 40, channels: 4, background: "#2563EB" },
    })
      .png()
      .toBuffer();
    const scarf = await sharp({
      create: { width: 20, height: 80, channels: 4, background: "#DB2777" },
    })
      .png()
      .toBuffer();
    const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }; // 60x40
    const fitted = await placeGarment(person, shirt, box);
    expect(fitted.needsReview).toBe(false);
    const stretched = await placeGarment(person, scarf, box);
    expect(stretched.needsReview).toBe(true);
    expect(stretched.notes[0]).toContain("stretched");
    const centre = ((H / 2) * W + W / 2) * 4;
    expect(Array.from(fitted.image.data.subarray(centre, centre + 3))).toEqual([
      0x25, 0x63, 0xeb,
    ]);
  });
});
