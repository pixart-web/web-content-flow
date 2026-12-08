import { describe, expect, it } from "vitest";

import { BRAND_AUTHORITY_INSTRUCTIONS } from "./shared/instructions";
import { CURRENT_PROMPT_VERSION, loadPromptCatalog } from "./registry";

describe("prompt registry", () => {
  it("uses immutable identities and bounded policies", async () => {
    const prompts = await loadPromptCatalog();
    const identities = prompts.map(
      (prompt) => `${prompt.key}@${prompt.version}`,
    );

    expect(prompts.length).toBeGreaterThanOrEqual(7);
    expect(new Set(identities).size).toBe(identities.length);
    expect(
      prompts.every((prompt) => prompt.version === CURRENT_PROMPT_VERSION),
    ).toBe(true);
    expect(
      prompts.every(
        (prompt) =>
          prompt.repairPolicy === "STRUCTURE_ONCE" &&
          prompt.maximumInputTokens > 0 &&
          prompt.maximumOutputTokens > 0,
      ),
    ).toBe(true);
  });

  it("forbids invented URLs, contacts and product attributes (1.1.0)", () => {
    expect(CURRENT_PROMPT_VERSION).toBe("1.3.0");
    expect(BRAND_AUTHORITY_INSTRUCTIONS).toContain("Do not invent URLs");
    expect(BRAND_AUTHORITY_INSTRUCTIONS).toContain(
      "Do not attribute materials, technologies",
    );
  });
});

describe("transformation prompts", () => {
  it("registers one transform prompt per content type, not for the brand profile", async () => {
    const { getPrompt } = await import("./registry");
    await loadPromptCatalog();
    expect(
      getPrompt("social.social_post.transform", CURRENT_PROMPT_VERSION),
    ).not.toBeNull();
    expect(
      getPrompt("website.home.transform", CURRENT_PROMPT_VERSION)?.purpose,
    ).toBe("WHOLE_ITEM_REGENERATION");
    expect(
      getPrompt(
        "brand_profile.brand_profile.transform",
        CURRENT_PROMPT_VERSION,
      ),
    ).toBeNull();
  });

  it("keeps the application's instructions apart from untrusted context", async () => {
    const { getPrompt } = await import("./registry");
    await loadPromptCatalog();
    const prompt = getPrompt("ads.meta_ad.transform", CURRENT_PROMPT_VERSION)!;
    const message = JSON.parse(
      prompt.buildUserMessage({
        transformation: { kind: "SHORTEN", instructions: "Shorten it." },
        currentSnapshot: { title: "Ad" },
      }),
    );
    expect(message).toEqual({
      task: "content.transform.shorten",
      transformationInstructions: "Shorten it.",
      untrustedGenerationContext: { currentSnapshot: { title: "Ad" } },
    });
  });
});
