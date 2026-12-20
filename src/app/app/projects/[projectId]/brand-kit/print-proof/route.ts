import {
  layoutComposition,
  renderCompositionSvg,
} from "@/domain/graphic/composition";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { loadBrandKit } from "@/server/graphic/brand-kit-service";
import { buildPrintProofPdf, preflightPdf } from "@/server/print/print-proof";

// Fase 17: the brand kit composition as an A4 print proof (3 mm bleed,
// 300 dpi), refused if its own preflight fails.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  const { userId } = await requireProjectOwner(projectId);
  const loaded = await loadBrandKit(getPrisma(), { userId, projectId });
  if (!loaded) return new Response("Not found", { status: 404 });
  const url = new URL(request.url);
  const title =
    url.searchParams.get("title")?.trim().slice(0, 300) || loaded.sample.title;
  const content = {
    title,
    ...(loaded.sample.body ? { body: loaded.sample.body } : {}),
    ...(loaded.sample.cta ? { cta: loaded.sample.cta } : {}),
  };
  const svg = renderCompositionSvg(
    layoutComposition(content, loaded.kit, {
      id: "a4",
      label: "A4",
      width: 2480,
      height: 3508,
    }),
  );
  const pdf = await buildPrintProofPdf(svg, { title });
  const report = preflightPdf(pdf);
  if (report.issues.length)
    return new Response(
      `The proof failed its checks: ${report.issues.join(" ")}`,
      { status: 500 },
    );
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="print-proof-a4.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
