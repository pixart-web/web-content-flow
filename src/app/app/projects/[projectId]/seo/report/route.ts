import { renderSeoReportMarkdown } from "@/domain/seo/seo-audit";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { getProjectSeo } from "@/server/services/seo-service";

// SEO Studio: the project's SEO report as a Markdown download.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const { project } = await requireProjectOwner(projectId);
  const { report } = await getProjectSeo(getPrisma(), project);
  const markdown = renderSeoReportMarkdown(report, {
    projectName: project.name,
    generatedAt: new Date(),
  });
  const name = project.name
    .normalize("NFD")
    .replace(/[^\w-]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLocaleLowerCase();
  return new Response(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="seo-report-${name || "project"}.md"`,
      "Cache-Control": "no-store",
    },
  });
}
