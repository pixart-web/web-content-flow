import { describe, expect, it } from "vitest";

import { linkReport, sitePlanFromBrief } from "./site-plan";

describe("website intelligence (fase 29)", () => {
  const brief = {
    brandName: "Forno Azul",
    productOrService: "Sourdough bread",
    selectedPages: ["about", "products", "blog"] as const,
  };

  it("builds a page map from the brief with no orphans", () => {
    const { document, menu } = sitePlanFromBrief(brief);
    expect(document.pages.map((p) => p.path)).toEqual([
      "/",
      "/about",
      "/products",
      "/blog",
      "/contact",
    ]);
    expect(menu).toEqual(["/", "/about", "/products", "/contact"]);
    // /blog is not in the menu, but the brief's map links nothing to it.
    expect(linkReport(document, menu)).toEqual({
      orphans: ["/blog"],
      broken: [],
    });
  });

  it("finds orphans and broken links after edits", () => {
    const { document, menu } = sitePlanFromBrief({
      ...brief,
      selectedPages: ["about", "faq"],
    });
    const edited = structuredClone(document);
    edited.pages.push({
      id: "promo",
      path: "/summer-promo",
      sections: [
        {
          id: "promo-body",
          type: "text",
          body: "Summer. [Old page](/specials)",
        },
      ],
    });
    const report = linkReport(edited, menu);
    expect(report.orphans).toEqual(["/summer-promo"]);
    expect(report.broken).toEqual([{ from: "/summer-promo", to: "/specials" }]);
    edited.pages[0]!.sections.push({
      id: "home-promo",
      type: "cta",
      label: "Promo",
      href: "/summer-promo",
    });
    expect(linkReport(edited, menu).orphans).toEqual([]);
  });
});
