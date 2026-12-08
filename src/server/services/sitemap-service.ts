import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { WebsitePageSnapshotSchema } from "@/domain/website/website-schemas";
import type { SitemapPage } from "@/domain/website/sitemap";

export async function websitePages(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
): Promise<SitemapPage[]> {
  const items = await prisma.contentItem.findMany({
    where: { projectId, module: "WEBSITE", project: { userId } },
    include: { currentVersion: true },
    orderBy: { createdAt: "asc" },
  });
  return items.flatMap((item) => {
    const page = WebsitePageSnapshotSchema.safeParse(
      item.currentVersion?.snapshot,
    );
    return page.success
      ? [
          {
            id: item.id,
            pageKey: page.data.pageKey,
            pageType: page.data.pageType,
            pageName: page.data.pageName,
            status: item.status,
            updatedAt: item.updatedAt,
          },
        ]
      : [];
  });
}
