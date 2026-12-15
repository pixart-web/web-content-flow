import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { BrandProfileSchema } from "@/domain/brand-profile/brand-profile-schema";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import { getGeneralCopySchema } from "@/domain/copy/copy-schemas";
import { buildEvaluationCases } from "@/server/ai/evaluation/cases";

import { createDeterministicCopySnapshot } from "./copy-handler";

async function brandProfile() {
  const cases = await buildEvaluationCases();
  return BrandProfileSchema.parse(
    (
      cases.find((c) => c.id.startsWith("copy."))!.context as {
        brandProfile: unknown;
      }
    ).brandProfile,
  );
}

describe("news, brand story and headline set copy types", () => {
  for (const type of ["NEWS_ARTICLE", "BRAND_STORY", "HEADLINE_SET"] as const) {
    it(`builds a valid ${type} and formats it`, async () => {
      const brand = await brandProfile();
      const snapshot = createDeterministicCopySnapshot(
        {
          kind: "COPY_ITEM_NEW",
          contentType: type,
          brandProfileVersionId: "brand-profile-v1",
        } as never,
        brand,
        "generation-job-1",
      );
      expect(getGeneralCopySchema(type).safeParse(snapshot).success).toBe(true);
      const definition = getContentTypeDefinition("COPY", type);
      expect(
        definition?.copyFormatter(snapshot as never).length,
      ).toBeGreaterThan(50);
    });
  }
});
