import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  likePattern,
  matches,
  snapshotText,
  snippet,
} from "@/domain/search/search-text";

export type SearchResults = {
  projects: { id: string; name: string; brandName: string }[];
  content: {
    id: string;
    title: string;
    module: string;
    status: string;
    projectId: string;
    projectName: string;
    snippet: string;
  }[];
  knowledge: {
    id: string;
    title: string;
    projectId: string;
    projectName: string;
    snippet: string;
  }[];
};

/**
 * Pesquisa global: projects, the current version of every content item and
 * knowledge documents of the signed-in owner. Plain ILIKE on this database:
 * no index service, works offline.
 */
export async function searchWorkspace(
  prisma: PrismaClient,
  userId: string,
  query: string,
): Promise<SearchResults> {
  if (query.length < 2) return { projects: [], content: [], knowledge: [] };
  const pattern = likePattern(query);
  const [projects, contentRows, knowledgeRows] = await Promise.all([
    prisma.project.findMany({
      where: {
        userId,
        OR: [
          { name: { contains: query, mode: "insensitive" } },
          { brandName: { contains: query, mode: "insensitive" } },
        ],
      },
      select: { id: true, name: true, brandName: true },
      take: 10,
    }),
    prisma.$queryRaw<{ id: string }[]>`
      SELECT ci."id"
      FROM "ContentItem" ci
      JOIN "Project" p ON p."id" = ci."projectId"
      LEFT JOIN "ContentItemVersion" v ON v."id" = ci."currentVersionId"
      WHERE p."userId" = ${userId}
        AND (ci."title" ILIKE ${pattern} OR v."snapshot"::text ILIKE ${pattern})
      ORDER BY ci."updatedAt" DESC
      LIMIT 40`,
    prisma.$queryRaw<{ id: string }[]>`
      SELECT d."id"
      FROM "KnowledgeDocument" d
      JOIN "Project" p ON p."id" = d."projectId"
      WHERE p."userId" = ${userId}
        AND (d."title" ILIKE ${pattern} OR d."content" ILIKE ${pattern})
      ORDER BY d."createdAt" DESC
      LIMIT 20`,
  ]);
  const [items, documents] = await Promise.all([
    prisma.contentItem.findMany({
      where: { id: { in: contentRows.map((row) => row.id) } },
      select: {
        id: true,
        title: true,
        module: true,
        status: true,
        projectId: true,
        updatedAt: true,
        project: { select: { name: true } },
        currentVersion: { select: { snapshot: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.knowledgeDocument.findMany({
      where: { id: { in: knowledgeRows.map((row) => row.id) } },
      select: {
        id: true,
        title: true,
        content: true,
        projectId: true,
        project: { select: { name: true } },
      },
    }),
  ]);
  return {
    projects,
    // The JSON text can match a technical field (an id, the model name):
    // keep only items whose visible text or title contains the query.
    content: items.flatMap((item) => {
      const text = snapshotText(item.currentVersion?.snapshot);
      if (!matches(item.title, query) && !matches(text, query)) return [];
      return [
        {
          id: item.id,
          title: item.title,
          module: item.module,
          status: item.status,
          projectId: item.projectId,
          projectName: item.project.name,
          snippet: snippet(text, query),
        },
      ];
    }),
    knowledge: documents.map((document) => ({
      id: document.id,
      title: document.title,
      projectId: document.projectId,
      projectName: document.project.name,
      snippet: snippet(document.content, query),
    })),
  };
}
