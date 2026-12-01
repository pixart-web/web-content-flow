import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  auditSite,
  buildJsonLd,
  type SeoDocument,
  type SeoSiteReport,
} from "@/domain/seo/seo-audit";
import {
  copyDocument,
  languageTagFor,
  seoLanguageFor,
  websitePageDocument,
} from "@/domain/seo/seo-documents";

export type ProjectSeo = {
  report: SeoSiteReport;
  jsonLd: Record<string, Record<string, unknown>[]>;
  itemPaths: Record<string, string>;
  languageTag: string;
};

/** SEO Studio: audits the current version of every website page and article. */
export async function getProjectSeo(
  prisma: PrismaClient,
  project: { id: string; brandName: string; outputLanguage: string },
): Promise<ProjectSeo> {
  const items = await prisma.contentItem.findMany({
    where: { projectId: project.id, module: { in: ["WEBSITE", "COPY"] } },
    select: {
      id: true,
      module: true,
      currentVersion: { select: { snapshot: true } },
    },
    orderBy: [{ module: "desc" }, { createdAt: "asc" }],
  });
  const documents: SeoDocument[] = [];
  const itemPaths: Record<string, string> = {};
  for (const item of items) {
    const snapshot = item.currentVersion?.snapshot;
    const document =
      item.module === "WEBSITE"
        ? websitePageDocument(item.id, snapshot)
        : copyDocument(item.id, snapshot);
    if (!document) continue;
    documents.push(document);
    itemPaths[item.id] =
      `/app/projects/${project.id}/content/${item.module.toLocaleLowerCase()}/${item.id}`;
  }
  const languageTag = languageTagFor(project.outputLanguage);
  const report = auditSite(documents, seoLanguageFor(project.outputLanguage));
  const jsonLd = Object.fromEntries(
    documents.map((document) => [
      document.id,
      buildJsonLd(document, { brandName: project.brandName, languageTag }),
    ]),
  );
  return { report, jsonLd, itemPaths, languageTag };
}
