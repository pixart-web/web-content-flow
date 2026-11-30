import { describe, expect, it } from "vitest";

import {
  auditDocument,
  auditSite,
  buildJsonLd,
  readability,
  renderSeoReportMarkdown,
  type SeoDocument,
  syllables,
} from "./seo-audit";
import {
  languageTagFor,
  seoLanguageFor,
  websitePageDocument,
} from "./seo-documents";

const provenance = {
  provider: "mock",
  model: "mock-website-v1",
  promptVersion: "website-page-1.0",
  schemaVersion: "1.0",
  requestId: "seo-test",
  generationJobId: null,
  brandProfileVersionId: "brand-profile-version-test",
  generatedAt: "2026-01-01T00:00:00.000Z",
  mock: true,
} as const;

const homePage = {
  schemaVersion: "1.0",
  pageKey: "home",
  pageType: "HOME",
  pageName: "Home",
  purpose: "Introduce the brand.",
  targetAudience: "Urban professionals.",
  seo: {
    title: "City footwear for daily commuting | UrbanStride",
    metaDescription:
      "UrbanStride designs city footwear for people who walk to work every day. See the collection and find your size.",
    primaryKeyword: "city footwear",
    secondaryKeywords: ["commuter shoes"],
  },
  hero: {
    headline: "City footwear for the daily commute",
    supportingText:
      "UrbanStride makes city footwear for people who walk to work. Read about our story on the About page.",
    primaryCTA: "Explore the collection",
  },
  sections: [
    {
      id: "home-intro",
      type: "INTRO",
      heading: "Designed for the commute",
      body: "Every pair starts with a walk across town. We test each design on real routes.",
    },
    {
      id: "home-faq",
      type: "FAQ",
      heading: "Questions",
      items: [{ question: "Do you ship?", answer: "Yes, across Portugal." }],
    },
  ],
  provenance,
} as const;

const aboutPage = {
  ...homePage,
  pageKey: "about",
  pageType: "ABOUT",
  pageName: "About",
  seo: {
    ...homePage.seo,
    title: "About UrbanStride, a city footwear studio",
    primaryKeyword: "footwear studio",
  },
  hero: { ...homePage.hero, headline: "Our footwear studio" },
} as const;

describe("SEO Studio", () => {
  it("counts syllables per language", () => {
    expect(syllables("make", "en")).toBe(1);
    expect(syllables("comfortable", "en")).toBe(4);
    expect(syllables("calçado", "pt")).toBe(3);
  });

  it("scores easy text higher than dense text", () => {
    const easy = readability("The cat sat. It was warm. We went home.", "en");
    const hard = readability(
      "Notwithstanding considerable organisational complexity, interdisciplinary collaboration necessitates comprehensive institutional accountability mechanisms.",
      "en",
    );
    expect(easy.score).toBeGreaterThan(hard.score);
    expect(hard.label).toBe("Very difficult");
  });

  it("maps a website page and flags what is missing", () => {
    const document = websitePageDocument("home", homePage);
    expect(document).not.toBeNull();
    expect(document!.path).toBe("/");
    expect(document!.faq).toHaveLength(1);
    const report = auditDocument(document!, "en");
    const byId = Object.fromEntries(
      report.checks.map((item) => [item.id, item]),
    );
    expect(byId.title!.status).toBe("pass");
    expect(byId.h1!.status).toBe("pass");
    expect(byId["keyword-placement"]!.status).toBe("pass");
    expect(byId.length!.status).toBe("warn");
    expect(report.score).toBeGreaterThan(50);
    expect(report.score).toBeLessThan(100);
  });

  it("fails a page without title or meta description", () => {
    const bare: SeoDocument = {
      id: "x",
      kind: "WEBSITE_PAGE",
      name: "Bare",
      path: "/bare",
      headings: [],
      paragraphs: ["Short text."],
      secondaryKeywords: [],
      faq: [],
      callsToAction: [],
    };
    const report = auditDocument(bare, "en");
    expect(report.checks.find((item) => item.id === "title")!.status).toBe(
      "fail",
    );
    expect(report.checks.find((item) => item.id === "meta")!.status).toBe(
      "fail",
    );
  });

  it("suggests internal links and detects duplicate metadata", () => {
    const home = websitePageDocument("home", homePage)!;
    const about = websitePageDocument("about", aboutPage)!;
    const site = auditSite([home, about], "en");
    expect(site.links).toContainEqual(
      expect.objectContaining({ fromId: "home", toId: "about" }),
    );
    expect(
      site.siteChecks.find((item) => item.id === "unique-metaDescription")!
        .status,
    ).toBe("warn");
    const markdown = renderSeoReportMarkdown(site, {
      projectName: "UrbanStride",
      generatedAt: new Date("2026-11-30T00:00:00Z"),
    });
    expect(markdown).toContain("# SEO report — UrbanStride");
    expect(markdown).toContain("Internal link suggestions");
  });

  it("builds WebPage, FAQPage and Organization JSON-LD", () => {
    const blocks = buildJsonLd(websitePageDocument("home", homePage)!, {
      brandName: "UrbanStride",
      languageTag: "en",
    });
    expect(blocks.map((block) => block["@type"])).toEqual([
      "WebPage",
      "FAQPage",
      "Organization",
    ]);
  });

  it("reads the project language", () => {
    expect(seoLanguageFor("Português (Portugal)")).toBe("pt");
    expect(seoLanguageFor("pt-PT")).toBe("pt");
    expect(seoLanguageFor("English")).toBe("en");
    expect(languageTagFor("Portuguese")).toBe("pt-PT");
  });
});
