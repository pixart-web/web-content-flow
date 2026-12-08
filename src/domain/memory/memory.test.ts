import { describe, expect, it } from "vitest";

import { MemoryInputSchema, memoryLines } from "./memory";

describe("project memory", () => {
  it("validates kind and length", () => {
    expect(
      MemoryInputSchema.safeParse({ kind: "AVOID", text: "Never say cheap" })
        .success,
    ).toBe(true);
    expect(
      MemoryInputSchema.safeParse({ kind: "OTHER", text: "x y z" }).success,
    ).toBe(false);
    expect(
      MemoryInputSchema.safeParse({ kind: "FACT", text: "ab" }).success,
    ).toBe(false);
  });

  it("puts pinned memories first and labels them", () => {
    const lines = memoryLines([
      {
        kind: "PREFERENCE",
        text: "Short  sentences",
        pinned: false,
        createdAt: new Date(2),
      },
      { kind: "AVOID", text: "No slang", pinned: true, createdAt: new Date(1) },
    ]);
    expect(lines).toEqual(["Avoid: No slang", "Preference: Short sentences"]);
  });
});

import { removedWordSuggestions } from "./memory";

describe("learning from edits", () => {
  it("suggests words removed in several pieces", () => {
    const suggestions = removedWordSuggestions([
      {
        generated: "Our revolutionary shoes are amazing",
        edited: "Our shoes are comfortable",
      },
      { generated: "A revolutionary sole", edited: "A cushioned sole" },
      { generated: "Amazing comfort", edited: "Real comfort" },
    ]);
    expect(suggestions.map((s) => s.word)).toEqual([
      "amazing",
      "revolutionary",
    ]);
  });
});
