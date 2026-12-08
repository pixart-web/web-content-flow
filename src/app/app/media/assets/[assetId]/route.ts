import { readFile } from "node:fs/promises";

import { requireUser } from "@/server/auth/require-user";
import { findOwnedAsset } from "@/server/assets/asset-service";
import { getPrisma } from "@/server/db/prisma";
import { mediaPath } from "@/server/video/media-store";

// A project file for its owner. SVG and documents are sandboxed: no scripts
// run, even when the file is opened directly.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ assetId: string }> },
) {
  const { assetId } = await params;
  const user = await requireUser("/app");
  const asset = await findOwnedAsset(getPrisma(), user.id, assetId);
  if (!asset) return new Response("Not found", { status: 404 });
  const bytes = await readFile(mediaPath(asset.storagePath)).catch(() => null);
  if (!bytes) return new Response("File missing", { status: 404 });
  const download = new URL(request.url).searchParams.get("download");
  const safeName = asset.fileName.replace(/[^\w.-]+/g, "-");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=300",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      "X-Content-Type-Options": "nosniff",
      ...(download ||
      !(
        asset.mimeType.startsWith("image/") ||
        asset.mimeType.startsWith("video/") ||
        asset.mimeType.startsWith("audio/")
      )
        ? { "Content-Disposition": `attachment; filename="${safeName}"` }
        : {}),
    },
  });
}
