import { describe, expect, it } from "vitest";

import { guidelinesHtml, guidelinesMarkdown } from "./brand-guidelines";
import type { BrandProfile } from "./brand-profile-schema";

const profile = {
  schemaVersion: "1.0",
  brandSummary: "Shoes <for> walking",
  positioning: "P",
  valueProposition: "V",
  mission: "M",
  vision: "Vi",
  values: ["Comfort"],
  targetAudienceSummary: "A",
  customerProblem: "C",
  brandPromise: "B",
  slogan: "Walk on",
  personality: ["Warm"],
  toneOfVoice: ["Clear"],
  writingGuidelines: ["Short sentences"],
  wordsToUse: [],
  wordsToAvoid: ["cheap"],
  visualDirection: "Calm",
  colorPalette: [{ name: "Ink", hex: "#111111", role: "Text" }],
  typographyRecommendations: ["Inter"],
  imageDirection: "Daylight",
  reusableImagePrompt: "x",
  keyMarketingMessages: ["Comfort all day"],
  primaryCallsToAction: ["Shop now"],
  provenance: {},
} as unknown as BrandProfile;

const input = {
  brandName: "UrbanStride",
  projectName: "Launch",
  profile,
  versionNumber: 3,
  assets: [
    {
      name: "Main",
      kind: "LOGO",
      role: "primary",
      mimeType: "image/png",
      altText: null,
      dataUri: "data:image/png;base64,AA",
    },
  ],
  generatedAt: new Date("2026-12-09T10:00:00Z"),
};

describe("brand guidelines", () => {
  it("renders Markdown with palette and kit, skipping empty lists", () => {
    const md = guidelinesMarkdown(input);
    expect(md).toContain("# UrbanStride — Brand guidelines");
    expect(md).toContain("| Ink | #111111 | Text |");
    expect(md).toContain("- Logo: Main (primary)");
    expect(md).not.toContain("## Words to use");
  });

  it("escapes text in the HTML document", () => {
    const html = guidelinesHtml(input);
    expect(html).toContain("Shoes &lt;for&gt; walking");
    expect(html).toContain('<img src="data:image/png;base64,AA" alt="Main">');
  });
});
