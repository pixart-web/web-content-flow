import { sitemapXml } from "@/domain/website/sitemap";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { websitePages } from "@/server/services/sitemap-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const user = await requireUser(`/app/projects/${projectId}/sitemap`);
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId: user.id },
    select: { websiteUrl: true },
  });
  if (!project) return new Response("Not found", { status: 404 });
  const pages = await websitePages(getPrisma(), user.id, projectId);
  return new Response(
    sitemapXml(project.websiteUrl ?? "https://example.com", pages),
    {
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Content-Disposition": 'attachment; filename="sitemap.xml"',
      },
    },
  );
}
