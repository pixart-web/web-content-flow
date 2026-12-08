import { readFile } from "node:fs/promises";

import {
  guidelinesHtml,
  guidelinesMarkdown,
  type GuidelineAsset,
} from "@/domain/brand-profile/brand-guidelines";
import { BrandProfileSchema } from "@/domain/brand-profile/brand-profile-schema";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { mediaPath } from "@/server/video/media-store";

const EMBED_LIMIT = 2 * 1024 * 1024;

// Brand guidelines document: ?format=md for Markdown, otherwise printable HTML.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const user = await requireUser(`/app/projects/${projectId}/brand-profile`);
  const prisma = getPrisma();
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId: user.id },
    include: { currentBrandProfileVersion: true },
  });
  const profile = BrandProfileSchema.safeParse(
    project?.currentBrandProfileVersion?.snapshot,
  );
  if (!project?.currentBrandProfileVersion || !profile.success)
    return new Response("Generate the Brand Profile first.", { status: 404 });
  const rows = await prisma.asset.findMany({
    where: { projectId, kind: { in: ["LOGO", "FONT"] } },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });
  const assets: GuidelineAsset[] = await Promise.all(
    rows.map(async (row) => {
      const embed = row.kind === "LOGO" && row.byteSize <= EMBED_LIMIT;
      const bytes = embed
        ? await readFile(mediaPath(row.storagePath)).catch(() => null)
        : null;
      return {
        name: row.name,
        kind: row.kind,
        role: row.role,
        mimeType: row.mimeType,
        altText: row.altText,
        ...(bytes
          ? {
              dataUri: `data:${row.mimeType};base64,${bytes.toString("base64")}`,
            }
          : {}),
      };
    }),
  );
  const input = {
    brandName: project.brandName,
    projectName: project.name,
    profile: profile.data,
    versionNumber: project.currentBrandProfileVersion.versionNumber,
    assets,
    generatedAt: new Date(),
  };
  const slug = project.brandName.replace(/[^\w-]+/g, "-").toLowerCase();
  if (new URL(request.url).searchParams.get("format") === "md")
    return new Response(guidelinesMarkdown(input), {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-brand-guidelines.md"`,
      },
    });
  return new Response(guidelinesHtml(input), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    },
  });
}
