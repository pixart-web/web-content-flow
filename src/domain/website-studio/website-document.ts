import { z } from "zod";

import {
  type AssetManifest,
  exportReadiness,
  LocalAssetIdSchema,
  type OpenResult,
  openVersioned,
} from "../studio-contracts/studio-contracts";

// WS-A1 (docs/technical/63): pages, sections and components of the Website
// Studio. A typed tree with stable ids and unique routes. Sections carry data
// only; presentation (palette, fonts, layout variants) belongs to WS-A2 and
// is referenced, never embedded. Pure model: no persistence, no rendering.

const StableIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

// Site-relative route: "/" or "/segment[/segment…]", lower case, no trailing
// slash, no "." or ".." segments.
export const RoutePathSchema = z
  .string()
  .max(200)
  .regex(/^\/$|^(\/[a-z0-9]+(?:-[a-z0-9]+)*)+$/, "Use a path like /about-us.");

const PlainText = (max: number) => z.string().trim().min(1).max(max);

const BannerSection = z
  .object({
    id: StableIdSchema,
    type: z.literal("banner"),
    image: LocalAssetIdSchema.optional(),
    heading: PlainText(160).optional(),
    subheading: PlainText(300).optional(),
  })
  .strict();

const TextSection = z
  .object({
    id: StableIdSchema,
    type: z.literal("text"),
    heading: PlainText(160).optional(),
    body: PlainText(20_000),
  })
  .strict();

const GallerySection = z
  .object({
    id: StableIdSchema,
    type: z.literal("gallery"),
    images: z.array(LocalAssetIdSchema).min(1).max(48),
  })
  .strict();

const CtaSection = z
  .object({
    id: StableIdSchema,
    type: z.literal("cta"),
    label: PlainText(80),
    // Internal route or absolute https URL.
    href: z.union([RoutePathSchema, z.url({ protocol: /^https$/ })]),
  })
  .strict();

export const WebsiteSectionSchema = z.discriminatedUnion("type", [
  BannerSection,
  TextSection,
  GallerySection,
  CtaSection,
]);
export type WebsiteSection = z.infer<typeof WebsiteSectionSchema>;

export const WebsitePageSchema = z
  .object({
    id: StableIdSchema,
    path: RoutePathSchema,
    title: PlainText(160).optional(),
    sections: z.array(WebsiteSectionSchema),
  })
  .strict();
export type WebsitePage = z.infer<typeof WebsitePageSchema>;

export const WebsiteDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    pages: z.array(WebsitePageSchema),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const pageIds = new Set<string>();
    const sectionIds = new Set<string>();
    const routes = new Set<string>();
    doc.pages.forEach((page, p) => {
      if (pageIds.has(page.id))
        ctx.addIssue({
          code: "custom",
          path: ["pages", p, "id"],
          message: `Duplicate page id "${page.id}".`,
        });
      pageIds.add(page.id);
      if (routes.has(page.path))
        ctx.addIssue({
          code: "custom",
          path: ["pages", p, "path"],
          message: `Route "${page.path}" is already used.`,
        });
      routes.add(page.path);
      page.sections.forEach((section, s) => {
        if (sectionIds.has(section.id))
          ctx.addIssue({
            code: "custom",
            path: ["pages", p, "sections", s, "id"],
            message: `Duplicate section id "${section.id}".`,
          });
        sectionIds.add(section.id);
      });
    });
  });

export type WebsiteDocument = z.infer<typeof WebsiteDocumentV1Schema>;

export const WEBSITE_SCHEMA_VERSION = 1;

export function openWebsiteDocument(raw: unknown): OpenResult<WebsiteDocument> {
  return openVersioned(raw, { 1: WebsiteDocumentV1Schema });
}

export function serializeWebsiteDocument(doc: WebsiteDocument): string {
  return JSON.stringify(WebsiteDocumentV1Schema.parse(doc));
}

// Copies a page to `newPath` with fresh page and section ids. Rejects a route
// that is already in use. The input document is never modified.
export function duplicatePage(
  doc: WebsiteDocument,
  pageId: string,
  newPath: string,
  newId: (kind: "page" | "section") => string,
): WebsiteDocument {
  const source = doc.pages.find((page) => page.id === pageId);
  if (!source) throw new Error(`Page "${pageId}" does not exist.`);
  const path = RoutePathSchema.parse(newPath);
  if (doc.pages.some((page) => page.path === path))
    throw new Error(`Route "${path}" is already used.`);
  const copy: WebsitePage = {
    ...structuredClone(source),
    id: newId("page"),
    path,
    sections: source.sections.map((section) => ({
      ...structuredClone(section),
      id: newId("section"),
    })),
  };
  return WebsiteDocumentV1Schema.parse({
    ...structuredClone(doc),
    pages: [...doc.pages.map((page) => structuredClone(page)), copy],
  });
}

export function websiteAssetIds(doc: WebsiteDocument): string[] {
  const ids = doc.pages.flatMap((page) =>
    page.sections.flatMap((section) => {
      if (section.type === "banner")
        return section.image ? [section.image] : [];
      if (section.type === "gallery") return section.images;
      return [];
    }),
  );
  return [...new Set(ids)];
}

export function websiteExportReadiness(
  doc: WebsiteDocument,
  manifest: AssetManifest,
  tenantId: string,
) {
  return exportReadiness(websiteAssetIds(doc), manifest, tenantId);
}
