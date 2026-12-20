import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { brandKitFromProfile, contrastRatio } from "@/domain/graphic/brand-kit";
import {
  FORMATS,
  layoutComposition,
  layoutIssues,
  renderCompositionSvg,
  resizeComposition,
} from "@/domain/graphic/composition";
import { initialsOf, renderLogoSvg } from "@/domain/logo/logo-spec";

// Fases 10 e 11 (doc 61): apply the brand kit to two formats; resize a
// square composition to vertical without cutting the title.

const TITLE_COLOUR = "#E0115F";
const profile = {
  colorPalette: [
    { name: "Ocean", hex: "#1D4ED8", role: "Primary" },
    { name: "Sun", hex: "#F59E0B", role: "Accent" },
    { name: "Paper", hex: "#FFF8EE", role: "Background" },
  ],
  typographyRecommendations: [
    "Headings: Playfair Display (serif)",
    "Body: Inter",
  ],
};
const logo = renderLogoSvg({
  version: 1,
  name: "Forno Azul",
  initials: initialsOf("Forno Azul"),
  shape: "circle",
  layout: "horizontal",
  font: "serif",
  primary: "#1D4ED8",
  secondary: "#FFFFFF",
});
const content = {
  title:
    "Fresh sourdough every morning, baked slowly for twenty-four hours in Porto",
  body: "Order before 10 pm and collect it warm the next day at any of our three shops.",
  cta: "Order now",
};

async function titleBox(svg: string, width: number, height: number) {
  const { data, info } = await sharp(Buffer.from(svg))
    .raw()
    .toBuffer({ resolveWithObject: true });
  let top = height,
    bottom = -1,
    left = width,
    right = -1;
  for (let y = 0; y < info.height; y += 1)
    for (let x = 0; x < info.width; x += 1) {
      const i = (y * info.width + x) * info.channels;
      if (
        Math.abs(data[i]! - 0xe0) < 24 &&
        data[i + 1]! < 60 &&
        Math.abs(data[i + 2]! - 0x5f) < 40
      ) {
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
  return { top, bottom, left, right };
}

describe("brand kit (fase 10)", () => {
  it("takes colours, fonts and logo from the profile, with readable text", () => {
    const kit = brandKitFromProfile(profile, logo);
    expect(kit.primary).toBe("#1D4ED8");
    expect(kit.accent).toBe("#F59E0B");
    expect(kit.background).toBe("#FFF8EE");
    expect(kit.headingFont).toEqual({
      name: "Playfair Display",
      role: "serif",
    });
    expect(kit.bodyFont).toEqual({ name: "Inter", role: "sans" });
    expect(contrastRatio(kit.text, kit.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(kit.surface, kit.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it("applies the same kit to two formats", () => {
    const kit = brandKitFromProfile(profile, logo);
    for (const format of [FORMATS.square, FORMATS.story]) {
      const layout = layoutComposition(content, kit, format);
      const svg = renderCompositionSvg(layout);
      expect(svg).toContain(`fill="${kit.background}"`);
      expect(svg).toContain(`fill="${kit.primary}"`);
      expect(svg).toContain("Playfair Display");
      expect(svg).toContain(">FA</text>");
      expect(layoutIssues(layout, content)).toEqual([]);
    }
  });
});

describe("graphic design resize (fase 11)", () => {
  it("re-lays a square composition as vertical without cutting the title", async () => {
    const kit = { ...brandKitFromProfile(profile), text: TITLE_COLOUR };
    const square = layoutComposition(
      { title: content.title },
      kit,
      FORMATS.square,
    );
    const story = resizeComposition(
      square,
      { title: content.title },
      FORMATS.story,
    );
    for (const layout of [square, story]) {
      expect(layoutIssues(layout, { title: content.title })).toEqual([]);
      const { width, height } = layout.format;
      const box = await titleBox(renderCompositionSvg(layout), width, height);
      // Drawn, and well inside the canvas on every side.
      expect(box.bottom).toBeGreaterThan(box.top);
      expect(box.left).toBeGreaterThan(layout.margin * 0.5);
      expect(box.right).toBeLessThan(width - layout.margin * 0.5);
      expect(box.top).toBeGreaterThan(layout.margin * 0.5);
      expect(box.bottom).toBeLessThan(height - layout.margin * 0.5);
    }
    expect(story.title.size).toBeGreaterThanOrEqual(square.title.size);
  }, 60_000);

  it("breaks a word longer than the line instead of letting it overflow", () => {
    const kit = brandKitFromProfile(profile);
    const title = "Supercalifragilisticexpialidociousbread for everyone";
    const layout = layoutComposition({ title }, kit, FORMATS.square);
    expect(layoutIssues(layout, { title })).toEqual([]);
    expect(layout.title.lines.some((line) => line.endsWith("-"))).toBe(true);
  });

  it("reports a title that cannot fit instead of cutting it", () => {
    const kit = brandKitFromProfile(profile);
    const title = Array.from({ length: 400 }, () => "word").join(" ");
    const layout = layoutComposition({ title }, kit, FORMATS.landscape);
    expect(layoutIssues(layout, { title })).toContain(
      "The title does not fit.",
    );
    expect(layout.title.lines.join(" ").split(" ")).toHaveLength(400);
  });
});
