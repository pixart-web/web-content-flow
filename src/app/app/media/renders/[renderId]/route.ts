import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { mediaPath } from "@/server/video/media-store";

const TYPES: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  gif: "image/gif",
  webp: "image/webp",
};

// A rendered clip, for its owner only, with Range support so the player
// can seek. ?download=1 saves it instead.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ renderId: string }> },
) {
  const { renderId } = await params;
  const user = await requireUser("/app");
  const render = await getPrisma().videoRender.findFirst({
    where: { id: renderId, project: { userId: user.id } },
    select: { outputFile: true, label: true },
  });
  if (!render?.outputFile) return new Response("Not found", { status: 404 });
  const path = mediaPath(render.outputFile);
  const { size } = await stat(path).catch(() => ({ size: -1 }));
  if (size < 0) return new Response("File missing", { status: 404 });
  const extension = render.outputFile.split(".").pop() ?? "mp4";
  const headers: Record<string, string> = {
    "Content-Type": TYPES[extension] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
  };
  if (new URL(request.url).searchParams.get("download"))
    headers["Content-Disposition"] =
      `attachment; filename="${render.label.replace(/[^\w-]+/g, "-")}.${extension}"`;
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1]
      ? Number(range[1])
      : Math.max(0, size - Number(range[2]));
    const end =
      range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${size}` },
      });
    return new Response(
      Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream,
      {
        status: 206,
        headers: {
          ...headers,
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Content-Length": String(end - start + 1),
        },
      },
    );
  }
  return new Response(
    Readable.toWeb(createReadStream(path)) as ReadableStream,
    { headers: { ...headers, "Content-Length": String(size) } },
  );
}
