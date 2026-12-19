import "server-only";

import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  AssetUpdateSchema,
  defaultKind,
  MAX_ASSET_BYTES,
  sniffFileType,
} from "@/domain/assets/assets";
import type { Result } from "@/lib/result/result";
import { mediaPath } from "@/server/video/media-store";

type AssetError = {
  code: "NOT_FOUND" | "TOO_LARGE" | "UNSUPPORTED" | "VALIDATION";
  message: string;
};

export async function saveAsset(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    fileName: string;
    bytes: Uint8Array;
    kind?: string;
    role?: string;
  },
): Promise<Result<{ id: string; duplicate: boolean }, AssetError>> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Project not found." },
    };
  if (input.bytes.byteLength > MAX_ASSET_BYTES)
    return {
      ok: false,
      error: { code: "TOO_LARGE", message: "Files can be up to 25 MB." },
    };
  const type = sniffFileType(input.bytes, input.fileName);
  if (!type)
    return {
      ok: false,
      error: {
        code: "UNSUPPORTED",
        message:
          "Use PNG, JPEG, WebP, GIF, SVG, WOFF, TTF, OTF, PDF, DOCX, TXT, MD, MP4 or MOV.",
      },
    };
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  const existing = await prisma.asset.findUnique({
    where: { projectId_sha256: { projectId: project.id, sha256 } },
  });
  if (existing)
    return { ok: true, value: { id: existing.id, duplicate: true } };
  const storagePath = `assets/${project.id}/${sha256}.${type.extension}`;
  const target = mediaPath(storagePath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, input.bytes);
  const name =
    input.fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .trim()
      .slice(0, 160) || "Untitled";
  const asset = await prisma.asset.create({
    data: {
      projectId: project.id,
      kind: defaultKind(type, input.kind),
      role: input.role?.slice(0, 40) || null,
      name,
      fileName: input.fileName.slice(0, 200),
      mimeType: type.mimeType,
      byteSize: input.bytes.byteLength,
      sha256,
      storagePath,
      // D-2: every asset starts with an immutable revision 1.
      revisions: {
        create: {
          revision: 1,
          sha256,
          mimeType: type.mimeType,
          byteSize: input.bytes.byteLength,
          storagePath,
          source: "UPLOAD",
          actorUserId: input.userId,
        },
      },
    },
  });
  await prisma.activityEvent.create({
    data: {
      projectId: project.id,
      actorUserId: input.userId,
      kind: "asset.uploaded",
      subjectType: "Asset",
      subjectId: asset.id,
      summary: `File added: ${name}`,
    },
  });
  return { ok: true, value: { id: asset.id, duplicate: false } };
}

export function listAssets(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
  kind?: string,
) {
  return prisma.asset.findMany({
    where: { projectId, project: { userId }, ...(kind ? { kind } : {}) },
    orderBy: [{ kind: "asc" }, { createdAt: "desc" }],
  });
}

export function findOwnedAsset(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
) {
  return prisma.asset.findFirst({
    where: { id: assetId, project: { userId } },
  });
}

export async function updateAsset(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
  input: unknown,
): Promise<Result<null, AssetError>> {
  const parsed = AssetUpdateSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check the details.",
      },
    };
  const asset = await findOwnedAsset(prisma, userId, assetId);
  if (!asset)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "File not found." },
    };
  // One file per role: giving a role moves it from the previous holder.
  if (parsed.data.role && parsed.data.role !== asset.role)
    await prisma.asset.updateMany({
      where: {
        projectId: asset.projectId,
        kind: asset.kind,
        role: parsed.data.role,
      },
      data: { role: null },
    });
  await prisma.asset.update({
    where: { id: asset.id },
    data: {
      name: parsed.data.name,
      role: parsed.data.role,
      altText: parsed.data.altText,
      tags: parsed.data.tags,
    },
  });
  return { ok: true, value: null };
}

export async function deleteAsset(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
) {
  const asset = await findOwnedAsset(prisma, userId, assetId);
  if (!asset) return false;
  const revisions = await prisma.assetRevision.findMany({
    where: { assetId: asset.id },
    select: { storagePath: true },
  });
  const paths = [
    ...new Set([asset.storagePath, ...revisions.map((r) => r.storagePath)]),
  ];
  await prisma.asset.delete({ where: { id: asset.id } });
  // Files are named by content hash, so an older revision's file can also be
  // another asset's current file or revision. Remove only what nothing else
  // still points at.
  for (const path of paths) {
    const [assets, others] = await Promise.all([
      prisma.asset.count({ where: { storagePath: path } }),
      prisma.assetRevision.count({ where: { storagePath: path } }),
    ]);
    if (assets === 0 && others === 0)
      await rm(mediaPath(path), { force: true });
  }
  await prisma.activityEvent.create({
    data: {
      projectId: asset.projectId,
      actorUserId: userId,
      kind: "asset.deleted",
      subjectType: "Asset",
      subjectId: asset.id,
      summary: `File removed: ${asset.name}`,
    },
  });
  return true;
}
