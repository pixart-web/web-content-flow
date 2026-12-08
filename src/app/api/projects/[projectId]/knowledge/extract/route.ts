import { NextResponse } from "next/server";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  EXTRACT_MAX_BYTES,
  extractDocumentText,
} from "@/server/knowledge/extract";
import { KNOWLEDGE_MAX_BYTES } from "@/server/knowledge/knowledge-service";
import { isSameOrigin } from "@/server/security/same-origin";

// Knowledge: text from a PDF or DOCX, returned to the form for review before
// it is added. The file itself is not stored.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const user = await requireUser(`/app/projects/${projectId}/knowledge`);
  const project = await getPrisma().project.findFirst({
    where: { id: projectId, userId: user.id },
    select: { id: true },
  });
  if (!project)
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > EXTRACT_MAX_BYTES + 100_000)
    return NextResponse.json(
      { error: "Files are limited to 25 MB." },
      { status: 413 },
    );
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File))
    return NextResponse.json({ error: "Choose a file." }, { status: 400 });
  try {
    const { text, format } = extractDocumentText(
      Buffer.from(await file.arrayBuffer()),
    );
    // Keep within the knowledge document limit.
    let content = text;
    while (Buffer.byteLength(content, "utf8") > KNOWLEDGE_MAX_BYTES)
      content = content.slice(0, Math.floor(content.length * 0.9));
    return NextResponse.json({
      text: content,
      format,
      truncated: content.length < text.length,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The file could not be read.",
      },
      { status: 422 },
    );
  }
}
