import "server-only";

import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { pipeline } from "node:stream/promises";

import { getServerEnv } from "@/lib/env/server";

// Rendered clips are plain files under MEDIA_DIR/renders/<project>/.
export function mediaRoot(): string {
  const configured = getServerEnv().MEDIA_DIR;
  return configured
    ? resolve(configured)
    : resolve(process.cwd(), ".data", "media");
}

/** Absolute path for a stored relative path, refusing anything outside. */
export function mediaPath(relative: string): string {
  if (isAbsolute(relative)) throw new Error("Media paths are relative.");
  const root = mediaRoot();
  const full = resolve(root, relative);
  if (!full.startsWith(root + sep)) throw new Error("Path outside media.");
  return full;
}

const MAX_BYTES = 1024 * 1024 * 1024;

/** Streams a response body to MEDIA_DIR; returns the relative path and size. */
export async function saveResponse(
  response: Response,
  relative: string,
): Promise<{ file: string; bytes: number }> {
  if (!response.ok || !response.body)
    throw new Error(`Download failed (HTTP ${response.status}).`);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) throw new Error("The video is larger than 1 GB.");
  const target = mediaPath(relative);
  await mkdir(join(target, ".."), { recursive: true });
  const partial = `${target}.part`;
  try {
    await pipeline(
      Readable.fromWeb(response.body as NodeReadableStream),
      createWriteStream(partial),
    );
    await rename(partial, target);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  const { size } = await stat(target);
  return { file: relative, bytes: size };
}
