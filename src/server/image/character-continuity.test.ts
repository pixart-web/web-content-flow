// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  type CharacterSheet,
  characterPrompt,
  reviewContinuity,
  traitBlock,
} from "@/domain/character/character";

import { dominantColours } from "./dominant-colours";

// Fase 23 (doc 61): reuse an original character in three shots and review
// visual continuity.
const sheet: CharacterSheet = {
  id: "rita",
  name: "Rita",
  traits: ["short curly red hair", "green raincoat", "yellow boots"],
  seed: 4242,
  palette: ["#C0392B", "#1E8449", "#F4D03F"],
  original: true,
};

const shot = (background: string, hair: string, coat: string, boots: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="100%" height="100%" fill="${background}"/><circle cx="100" cy="60" r="35" fill="${hair}"/><rect x="60" y="100" width="80" height="140" fill="${coat}"/><rect x="65" y="250" width="70" height="30" fill="${boots}"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

describe("character continuity (fase 23)", () => {
  it("uses the same traits and seed in three shots", () => {
    const prompts = [
      { action: "unlocks the bakery door", setting: "street at dawn" },
      {
        action: "kneads dough",
        setting: "bakery kitchen",
        framing: "close-up",
      },
      { action: "hands a loaf to a customer", setting: "shop counter" },
    ].map((s) => characterPrompt(sheet, s));
    for (const prompt of prompts)
      expect(prompt.startsWith(traitBlock(sheet))).toBe(true);
    expect(new Set(prompts).size).toBe(3);
  });

  it("passes consistent shots and flags the one where the coat changed", async () => {
    const images = [
      await shot("#87CEEB", "#C0392B", "#1E8449", "#F4D03F"),
      await shot("#D5D8DC", "#C0392B", "#1E8449", "#F4D03F"),
      await shot("#FDEBD0", "#C0392B", "#2E4053", "#F4D03F"),
    ];
    const colours = await Promise.all(
      images.map(async (bytes, index) => ({
        shotId: `shot-${index + 1}`,
        colours: await dominantColours(bytes),
      })),
    );
    const review = reviewContinuity(sheet, colours);
    expect(review.map((r) => r.consistent)).toEqual([true, true, false]);
    expect(review[2]!.missing).toEqual(["#1E8449"]);
    expect(review[2]!.needsReview).toBe(true);
  });

  it("adds up the shades of a colour, so a small shaded detail still counts", () => {
    // Yellow boots in light and shadow: no single shade reaches the minimum.
    const shades = ["#F4D03F", "#E0C040", "#D0B030", "#FFE060"].map((hex) => ({
      hex,
      share: 0.001,
    }));
    const base = [
      { hex: "#C0392B", share: 0.05 },
      { hex: "#1E8449", share: 0.05 },
    ];
    const [withBoots, withoutBoots] = reviewContinuity(sheet, [
      { shotId: "a", colours: [...base, ...shades] },
      { shotId: "b", colours: [...base, { hex: "#3060C0", share: 0.2 }] },
    ]);
    expect(withBoots!.consistent).toBe(true);
    expect(withoutBoots!.missing).toEqual(["#F4D03F"]);
  });
});
