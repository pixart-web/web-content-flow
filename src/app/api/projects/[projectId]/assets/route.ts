import { NextResponse } from "next/server";

import { requireUser } from "@/server/auth/require-user";
import { saveAsset } from "@/server/assets/asset-service";
import { isSameOrigin } from "@/server/security/same-origin";
import { getPrisma } from "@/server/db/prisma";

// Upload of brand assets and project files (multipart, one or more files).
// Same-origin only; the session cookie identifies the owner.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const { projectId } = await params;
  if (!isSameOrigin(request))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const user = await requireUser(`/app/projects/${projectId}/assets`);
  const form = await request.formData().catch(() => null);
  if (!form)
    return NextResponse.json({ error: "Send files." }, { status: 400 });
  const kind = String(form.get("kind") ?? "") || undefined;
  const files = form
    .getAll("files")
    .filter((v): v is File => v instanceof File);
  if (!files.length)
    return NextResponse.json(
      { error: "Choose at least one file." },
      { status: 400 },
    );
  const results = [];
  for (const file of files.slice(0, 20)) {
    const result = await saveAsset(getPrisma(), {
      userId: user.id,
      projectId,
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      ...(kind ? { kind } : {}),
    });
    results.push(
      result.ok
        ? { name: file.name, ok: true, duplicate: result.value.duplicate }
        : { name: file.name, ok: false, error: result.error.message },
    );
  }
  return NextResponse.json({ results });
}
