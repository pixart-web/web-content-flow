import { renderPage } from "@/domain/website-studio/render";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { openSite } from "@/server/studios/website-editor-studio";

// The saved site as a visitor sees it, one page at a time. Same renderer as
// the editor's live preview. No script may run in it.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const user = await requireUser(`/app/projects/${projectId}`);
  const url = new URL(request.url);
  const revision = Number(url.searchParams.get("revision")) || undefined;
  const site = await openSite(
    getPrisma(),
    { userId: user.id, projectId },
    { ...(revision ? { revision } : {}) },
  );
  if (!site) return new Response("Not found", { status: 404 });
  const doc = site.website.body;
  const pageId = url.searchParams.get("page") ?? doc.pages[0]?.id ?? "";
  if (!doc.pages.some((p) => p.id === pageId))
    return new Response("Not found", { status: 404 });
  const base = `/app/projects/${projectId}/studios/website-editor/preview`;
  const html = renderPage({
    doc,
    pageId,
    theme: site.theme.body,
    presentation: site.presentation.body,
    siteName: site.siteName,
    assetUrl: (id) => `/app/media/assets/${encodeURIComponent(id)}`,
    routeHref: (path) => {
      const target = doc.pages.find((p) => p.path === path);
      return target
        ? `${base}?${new URLSearchParams({ page: target.id, ...(revision ? { revision: String(revision) } : {}) })}`
        : "#";
    },
  });
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
