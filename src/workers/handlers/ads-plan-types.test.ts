import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  AdsSnapshotSchema,
  AdsCampaignPlanSnapshotSchema,
} from "@/domain/ads/ads-schemas";
import { BrandProfileSchema } from "@/domain/brand-profile/brand-profile-schema";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import { buildEvaluationCases } from "@/server/ai/evaluation/cases";

import { createDeterministicAdsSnapshot } from "./ads-handler";

async function adsCase() {
  const cases = await buildEvaluationCases();
  const found = cases.find((c) => c.id === "ads.meta_ad")!;
  const context = found.context as {
    brandProfile: unknown;
    request: Record<string, unknown>;
  };
  return {
    brand: BrandProfileSchema.parse(context.brandProfile),
    request: context.request,
  };
}

describe("campaign plan and A/B test plan ads types", () => {
  for (const type of ["CAMPAIGN_PLAN", "AB_TEST_PLAN"] as const) {
    it(`builds a valid ${type} and formats it`, async () => {
      const { brand, request } = await adsCase();
      const snapshot = createDeterministicAdsSnapshot(
        { ...request, contentType: type } as never,
        brand,
        "generation-job-1",
      );
      expect(AdsSnapshotSchema.safeParse(snapshot).success).toBe(true);
      expect(snapshot.contentType).toBe(type);
      const definition = getContentTypeDefinition("ADS", type);
      expect(
        definition?.copyFormatter(snapshot as never).length,
      ).toBeGreaterThan(100);
    });
  }

  it("rejects a budget split that does not add up to 100%", async () => {
    const { brand, request } = await adsCase();
    const snapshot = createDeterministicAdsSnapshot(
      { ...request, contentType: "CAMPAIGN_PLAN" } as never,
      brand,
      "generation-job-1",
    );
    if (snapshot.contentType !== "CAMPAIGN_PLAN") throw new Error("type");
    const broken = {
      ...snapshot,
      budgetSplit: snapshot.budgetSplit.map((part, index) =>
        index === 0 ? { ...part, sharePercent: part.sharePercent + 5 } : part,
      ),
    };
    expect(AdsCampaignPlanSnapshotSchema.safeParse(broken).success).toBe(false);
  });
});
