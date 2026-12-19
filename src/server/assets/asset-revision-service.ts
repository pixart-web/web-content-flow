import "server-only";

import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_ASSET_BYTES, sniffFileType } from "@/domain/assets/assets";
import {
  type AssetRef,
  AssetRefSchema,
} from "@/domain/studio-contracts/studio-contracts";
import type { Result } from "@/lib/result/result";
import { isUniqueViolation } from "@/server/services/job-idempotency";
import { mediaPath } from "@/server/video/media-store";

// D-2 / ADR-080 (doc 61): revisions of library assets. A revision is never
// changed: a new file or a restore appends one, and the Asset row moves its
// "current" pointer (sha256, storagePath, mimeType, byteSize) to it, so every
// existing reader of Asset keeps working. The tenant is the owning account
// (User); access is checked on every call.

type RevisionError = {
  code:
    | "NOT_FOUND"
    | "TOO_LARGE"
    | "UNSUPPORTED"
    | "SAME_FILE"
    | "DUPLICATE"
    | "CONFLICT";
  message: string;
};

const notFound: Result<never, RevisionError> = {
  ok: false,
  error: { code: "NOT_FOUND", message: "Asset not found." },
};

const staleRevision: Result<never, RevisionError> = {
  ok: false,
  error: {
    code: "CONFLICT",
    message: "The file changed meanwhile. Reload and try again.",
  },
};

async function ownedAsset(prisma: PrismaClient, userId: string, id: string) {
  return prisma.asset.findFirst({
    where: { id, project: { userId } },
    include: {
      revisions: { orderBy: { revision: "desc" }, take: 1 },
    },
  });
}

/** Revisions of an asset the user owns, newest first. */
export async function listAssetRevisions(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
) {
  const asset = await ownedAsset(prisma, userId, assetId);
  if (!asset) return null;
  return prisma.assetRevision.findMany({
    where: { assetId },
    orderBy: { revision: "desc" },
  });
}

/** The AssetRef of an asset's current revision. */
export async function currentAssetRef(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
): Promise<AssetRef | null> {
  const asset = await ownedAsset(prisma, userId, assetId);
  const latest = asset?.revisions[0];
  if (!asset || !latest) return null;
  return {
    tenantId: userId,
    assetId,
    revision: latest.revision,
    sha256: latest.sha256,
  };
}

/**
 * The revision an AssetRef names, or null when the ref is for another
 * tenant, the asset is gone or no longer the user's, or the hash differs.
 */
export async function resolveAssetRef(
  prisma: PrismaClient,
  userId: string,
  ref: AssetRef,
) {
  const parsed = AssetRefSchema.safeParse(ref);
  if (!parsed.success || parsed.data.tenantId !== userId) return null;
  const revision = await prisma.assetRevision.findFirst({
    where: {
      assetId: parsed.data.assetId,
      revision: parsed.data.revision,
      asset: { project: { userId } },
    },
  });
  return revision && revision.sha256 === parsed.data.sha256 ? revision : null;
}

// Appends a revision and moves the Asset's current pointer, in one
// transaction. `expected` is the revision the caller saw; a concurrent
// change makes this fail with CONFLICT instead of skipping a number.
async function appendRevision(
  prisma: PrismaClient,
  input: {
    assetId: string;
    projectId: string;
    expected: number;
    userId: string;
    source: "REPLACE" | "RESTORE";
    file: {
      sha256: string;
      mimeType: string;
      byteSize: number;
      storagePath: string;
    };
    summary: string;
  },
): Promise<Result<{ revision: number }, RevisionError>> {
  // The Asset row's (projectId, sha256) is unique: another asset with this
  // content already exists, so this file cannot become this asset's current.
  const other = await prisma.asset.findFirst({
    where: {
      projectId: input.projectId,
      sha256: input.file.sha256,
      NOT: { id: input.assetId },
    },
    select: { id: true },
  });
  if (other)
    return {
      ok: false,
      error: {
        code: "DUPLICATE",
        message: "Another file in this project already has this content.",
      },
    };
  const revision = input.expected + 1;
  try {
    await prisma.$transaction([
      prisma.assetRevision.create({
        data: {
          assetId: input.assetId,
          revision,
          ...input.file,
          source: input.source,
          actorUserId: input.userId,
        },
      }),
      prisma.asset.update({
        where: { id: input.assetId },
        data: input.file,
      }),
      prisma.activityEvent.create({
        data: {
          projectId: input.projectId,
          actorUserId: input.userId,
          kind:
            input.source === "RESTORE" ? "asset.restored" : "asset.replaced",
          subjectType: "Asset",
          subjectId: input.assetId,
          summary: input.summary,
        },
      }),
    ]);
  } catch (error: unknown) {
    if (!isUniqueViolation(error)) throw error;
    // A concurrent change took this revision number first.
    return {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "The file changed meanwhile. Reload and try again.",
      },
    };
  }
  return { ok: true, value: { revision } };
}

/** Replaces an asset's file with a new one, as a new revision. */
export async function replaceAssetFile(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetId: string;
    fileName: string;
    bytes: Uint8Array;
    // The revision the user was looking at; a newer one makes this CONFLICT.
    baseRevision?: number;
  },
): Promise<Result<{ revision: number }, RevisionError>> {
  const asset = await ownedAsset(prisma, input.userId, input.assetId);
  const latest = asset?.revisions[0];
  if (!asset || !latest) return notFound;
  if (
    input.baseRevision !== undefined &&
    input.baseRevision !== latest.revision
  )
    return staleRevision;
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
        message: "This file type is not supported.",
      },
    };
  const sha256 = createHash("sha256").update(input.bytes).digest("hex");
  if (sha256 === latest.sha256)
    return {
      ok: false,
      error: {
        code: "SAME_FILE",
        message: "This is already the current file.",
      },
    };
  const storagePath = `assets/${asset.projectId}/${sha256}.${type.extension}`;
  const target = mediaPath(storagePath);
  await mkdir(dirname(target), { recursive: true });
  // Content-addressed: the same bytes always land at the same path, so
  // writing again is harmless.
  await writeFile(target, input.bytes);
  return appendRevision(prisma, {
    assetId: asset.id,
    projectId: asset.projectId,
    expected: latest.revision,
    userId: input.userId,
    source: "REPLACE",
    file: {
      sha256,
      mimeType: type.mimeType,
      byteSize: input.bytes.byteLength,
      storagePath,
    },
    summary: `File replaced: ${asset.name} (revision ${latest.revision + 1})`,
  });
}

/** Makes an earlier revision current again by appending a copy of it. */
export async function restoreAssetRevision(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetId: string;
    revision: number;
    baseRevision?: number;
  },
): Promise<Result<{ revision: number }, RevisionError>> {
  const asset = await ownedAsset(prisma, input.userId, input.assetId);
  const latest = asset?.revisions[0];
  if (!asset || !latest) return notFound;
  if (
    input.baseRevision !== undefined &&
    input.baseRevision !== latest.revision
  )
    return staleRevision;
  const source = await prisma.assetRevision.findUnique({
    where: {
      assetId_revision: { assetId: asset.id, revision: input.revision },
    },
  });
  if (!source) return notFound;
  if (source.sha256 === latest.sha256)
    return {
      ok: false,
      error: {
        code: "SAME_FILE",
        message: "This is already the current file.",
      },
    };
  return appendRevision(prisma, {
    assetId: asset.id,
    projectId: asset.projectId,
    expected: latest.revision,
    userId: input.userId,
    source: "RESTORE",
    file: {
      sha256: source.sha256,
      mimeType: source.mimeType,
      byteSize: source.byteSize,
      storagePath: source.storagePath,
    },
    summary: `File restored: ${asset.name} (revision ${input.revision})`,
  });
}
