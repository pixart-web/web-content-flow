import { describe, expect, it } from "vitest";

import type { BrandKit } from "@/domain/graphic/composition";

import { AD_FORMATS, buildAdCampaign } from "./ad-campaign";

const kit: BrandKit = {
  background: "#F8FAFC",
  surface: "#FFFFFF",
  text: "#0F172A",
  primary: "#1D4ED8",
  accent: "#F59E0B",
  headingFont: { name: "Inter", role: "sans" },
  bodyFont: { name: "Inter", role: "sans" },
};

describe("ads studio (fase 34)", () => {
  it("lays out a campaign in two formats and exports both", () => {
    const campaign = buildAdCampaign(
      {
        title: "Fresh sourdough daily",
        body: "Baked in Porto before sunrise.",
        cta: "Order now",
      },
      kit,
      [AD_FORMATS.feed, AD_FORMATS.story],
    );
    expect(campaign.exportable).toBe(true);
    for (const result of campaign.results) {
      expect(result.issues).toEqual([]);
      expect(result.svg).toContain(
        `viewBox="0 0 ${result.format.width} ${result.format.height}"`,
      );
    }
  });

  it("blocks the export when the text is cut in a format", () => {
    const content = {
      title: "Fresh sourdough every single morning",
      body: "Slow fermented for twenty four hours with flour milled in the north of Portugal and baked before sunrise.",
      cta: "Order now",
    };
    const campaign = buildAdCampaign(content, kit, [
      AD_FORMATS.feed,
      AD_FORMATS.leaderboard,
    ]);
    expect(campaign.exportable).toBe(false);
    const [feed, banner] = campaign.results;
    expect(feed!.exportable).toBe(true);
    expect(banner!.exportable).toBe(false);
    expect(banner!.svg).toBeNull();
    expect(banner!.issues.join(" ")).toMatch(/does not fit|was cut|too small/);
    const tooLong = buildAdCampaign(
      { ...content, title: "A".repeat(41) },
      kit,
      [AD_FORMATS.feed],
    );
    expect(tooLong.results[0]!.issues).toContain(
      "The title is longer than 40 characters.",
    );
  });
});
