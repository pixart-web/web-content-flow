import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  recommendations,
  type Recommendation,
} from "@/domain/automation/automation";

/** Next-best actions for one project, from its own data (no AI, no network). */
export async function projectRecommendations(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    withSeo?: boolean;
    wordpressConnected: boolean;
  },
): Promise<Recommendation[]> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: {
      id: true,
      name: true,
      brandName: true,
      outputLanguage: true,
      currentBrandProfileVersionId: true,
    },
  });
  if (!project) return [];
  const [items, knowledgeDocuments, imagesWithoutAlt, rules, tasks] =
    await Promise.all([
      prisma.contentItem.findMany({
        where: { projectId: project.id, type: { not: "FOUNDATION_COPY" } },
        select: {
          id: true,
          module: true,
          title: true,
          status: true,
          dueDate: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
        take: 500,
      }),
      prisma.knowledgeDocument.count({ where: { projectId: project.id } }),
      prisma.asset.count({
        where: {
          projectId: project.id,
          mimeType: { startsWith: "image/" },
          OR: [{ altText: null }, { altText: "" }],
        },
      }),
      prisma.workflowRule.count({ where: { projectId: project.id } }),
      prisma.scheduledTask.count({ where: { projectId: project.id } }),
    ]);
  let seoScore: number | null = null;
  if (input.withSeo) {
    const { getProjectSeo } = await import("@/server/services/seo-service");
    const seo = await getProjectSeo(prisma, project);
    seoScore = seo.report.pages.length ? seo.report.score : null;
  }
  return recommendations({
    projectId: project.id,
    projectName: project.name,
    hasBrandProfile: Boolean(project.currentBrandProfileVersionId),
    knowledgeDocuments,
    items,
    imagesWithoutAlt,
    seoScore,
    rules,
    tasks,
    wordpressConnected: input.wordpressConnected,
  });
}
