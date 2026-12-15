import { describe, expect, it } from "vitest";

import { buildSitemap, sitemapXml } from "./sitemap";

const page = (pageType: string, pageKey: string, status = "APPROVED") => ({
  id: pageKey,
  pageKey,
  pageType,
  pageName: pageKey.replace(/^\w/, (c) => c.toUpperCase()),
  status,
  updatedAt: new Date("2026-12-01T00:00:00Z"),
});

describe("website sitemap", () => {
  it("orders the menu and keeps Contact last", () => {
    const map = buildSitemap([
      page("CONTACT", "contact"),
      page("FAQ", "faq"),
      page("HOME", "home"),
      page("ABOUT", "about"),
    ]);
    expect(map.tree[0]?.path).toBe("/");
    expect(map.mainMenu.map((m) => m.path)).toEqual([
      "/about",
      "/faq",
      "/contact",
    ]);
    expect(map.hasHome && map.hasContact).toBe(true);
  });

  it("flags two pages on the same path", () => {
    expect(
      buildSitemap([page("CUSTOM", "offer"), page("CUSTOM", "offer")])
        .duplicates,
    ).toHaveLength(1);
  });

  it("lists only approved or published pages in sitemap.xml", () => {
    const xml = sitemapXml("https://acme.pt/", [
      page("HOME", "home"),
      page("ABOUT", "about", "DRAFT"),
    ]);
    expect(xml).toContain("<loc>https://acme.pt/</loc>");
    expect(xml).not.toContain("/about");
  });
});
