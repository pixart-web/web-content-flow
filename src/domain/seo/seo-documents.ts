import { GeneralCopySnapshotSchema } from "@/domain/copy/copy-schemas";
import { WebsitePageSnapshotSchema } from "@/domain/website/website-schemas";

import type { SeoDocument, SeoLanguage } from "./seo-audit";

/** "Portuguese", "pt-PT", "Português (Brasil)" → pt; anything else → en. */
export function seoLanguageFor(outputLanguage: string): SeoLanguage {
  const value = outputLanguage
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase();
  return value.startsWith("pt") || value.includes("portug") ? "pt" : "en";
}

export function languageTagFor(outputLanguage: string): string {
  return seoLanguageFor(outputLanguage) === "pt" ? "pt-PT" : "en";
}

function slug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** A website page snapshot as an SEO document, or null if it is not one. */
export function websitePageDocument(
  id: string,
  snapshot: unknown,
): SeoDocument | null {
  const parsed = WebsitePageSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) return null;
  const page = parsed.data;
  const headings: string[] = [];
  const paragraphs: string[] = [page.hero.supportingText];
  const faq: SeoDocument["faq"] = [];
  for (const section of page.sections) {
    headings.push(section.heading);
    switch (section.type) {
      case "FAQ":
        for (const item of section.items) {
          faq.push(item);
          paragraphs.push(`${item.question} ${item.answer}`);
        }
        break;
      case "CTA":
        paragraphs.push(section.body);
        break;
      case "PROCESS":
        for (const step of section.steps)
          paragraphs.push(`${step.title}. ${step.description}`);
        break;
      case "BENEFITS":
      case "FEATURES":
      case "SERVICES":
      case "PRICING":
        for (const item of section.items)
          paragraphs.push(`${item.title}. ${item.description}`);
        break;
      default:
        paragraphs.push(section.body);
    }
  }
  if (page.finalCTA) {
    headings.push(page.finalCTA.heading);
    paragraphs.push(page.finalCTA.body);
  }
  return {
    id,
    kind: "WEBSITE_PAGE",
    name: page.pageName,
    path: page.pageType === "HOME" ? "/" : `/${page.pageKey}`,
    title: page.seo.title,
    metaDescription: page.seo.metaDescription,
    h1: page.hero.headline,
    headings,
    paragraphs,
    primaryKeyword: page.seo.primaryKeyword,
    secondaryKeywords: page.seo.secondaryKeywords,
    faq,
    callsToAction: [
      page.hero.primaryCTA,
      ...(page.hero.secondaryCTA ? [page.hero.secondaryCTA] : []),
      ...page.sections.flatMap((section) =>
        section.type === "CTA" ? [section.callToAction] : [],
      ),
      ...(page.finalCTA ? [page.finalCTA.callToAction] : []),
    ],
  };
}

/** Article drafts, blog outlines and other long copy as SEO documents. */
export function copyDocument(
  id: string,
  snapshot: unknown,
): SeoDocument | null {
  const parsed = GeneralCopySnapshotSchema.safeParse(snapshot);
  if (!parsed.success) return null;
  const copy = parsed.data;
  if (copy.contentType === "ARTICLE_DRAFT")
    return {
      id,
      kind: "ARTICLE",
      name: copy.title,
      path: `/blog/${slug(copy.headline)}`,
      title: copy.seoTitle,
      metaDescription: copy.metaDescription,
      h1: copy.headline,
      headings: copy.sections.flatMap(({ heading }) =>
        heading ? [heading] : [],
      ),
      paragraphs: [
        copy.introduction,
        ...copy.sections.map(({ body }) => body),
        copy.conclusion,
      ],
      primaryKeyword: copy.primaryKeyword,
      secondaryKeywords: copy.secondaryKeywords ?? [],
      faq: [],
      callsToAction: copy.callToAction ? [copy.callToAction] : [],
    };
  if (
    copy.contentType === "PRODUCT_DESCRIPTION" ||
    copy.contentType === "SERVICE_DESCRIPTION"
  ) {
    const strings = collectStrings(copy);
    return {
      id,
      kind: "COPY",
      name: copy.title,
      path: `/${slug(copy.title)}`,
      title:
        "seoTitle" in copy && typeof copy.seoTitle === "string"
          ? copy.seoTitle
          : undefined,
      metaDescription:
        "metaDescription" in copy && typeof copy.metaDescription === "string"
          ? copy.metaDescription
          : undefined,
      h1: copy.title,
      headings: [],
      paragraphs: strings,
      primaryKeyword:
        "primaryKeyword" in copy && typeof copy.primaryKeyword === "string"
          ? copy.primaryKeyword
          : undefined,
      secondaryKeywords: [],
      faq: [],
      callsToAction: [],
    };
  }
  return null;
}

const SKIPPED = new Set([
  "id",
  "schemaVersion",
  "contentType",
  "provenance",
  "notes",
  "title",
  "seoTitle",
  "metaDescription",
  "primaryKeyword",
  "factCheckNotes",
]);

function collectStrings(value: unknown, key = ""): string[] {
  if (SKIPPED.has(key)) return [];
  if (typeof value === "string") return value.length > 20 ? [value] : [];
  if (Array.isArray(value))
    return value.flatMap((entry) => collectStrings(entry));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([childKey, child]) =>
      collectStrings(child, childKey),
    );
  return [];
}
