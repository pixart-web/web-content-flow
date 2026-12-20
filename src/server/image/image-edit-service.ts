import "server-only";

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import type { Result } from "@/lib/result/result";
import {
  replaceAssetFile,
  restoreAssetRevision,
} from "@/server/assets/asset-revision-service";
import { saveAsset } from "@/server/assets/asset-service";
import { mediaPath } from "@/server/video/media-store";

import {
  type Adjustments,
  adjust,
  applyMasked,
  autoProductMask,
  decodeImage,
  encodePng,
  type MaskOperation,
  type MaskShape,
  maskCoverage,
  placeGarment,
  rasterMask,
  regionHash,
  replaceBackground,
} from "./image-ops";

// Fases 13 a 16: every edit is a new asset revision (D-2), so undo is
// restoring the revision before it, and the original file is never
// rewritten.

type EditError = { code: string; message: string };

const RASTER = new Set(["image/png", "image/jpeg", "image/webp"]);

async function currentImage(
  prisma: PrismaClient,
  userId: string,
  assetId: string,
) {
  const asset = await prisma.asset.findFirst({
    where: { id: assetId, project: { userId } },
    include: { revisions: { orderBy: { revision: "desc" }, take: 1 } },
  });
  const latest = asset?.revisions[0];
  if (!asset || !latest || !RASTER.has(latest.mimeType)) return null;
  const bytes = await readFile(mediaPath(latest.storagePath));
  return { asset, latest, bytes };
}

const pngName = (fileName: string, suffix: string) =>
  `${fileName.replace(/\.[^.]+$/, "")}-${suffix}.png`;

async function saveRevision(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetId: string;
    fileName: string;
    baseRevision: number;
    png: Buffer;
  },
): Promise<Result<{ revision: number }, EditError>> {
  const result = await replaceAssetFile(prisma, {
    userId: input.userId,
    assetId: input.assetId,
    fileName: input.fileName,
    bytes: input.png,
    baseRevision: input.baseRevision,
  });
  return result.ok ? result : { ok: false, error: result.error };
}

export async function editImageWithMask(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetId: string;
    baseRevision: number;
    shapes: readonly MaskShape[];
    invert?: boolean;
    operation: MaskOperation;
  },
): Promise<Result<{ revision: number }, EditError>> {
  const current = await currentImage(prisma, input.userId, input.assetId);
  if (!current)
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Choose a PNG, JPEG or WebP image.",
      },
    };
  const image = await decodeImage(current.bytes);
  const mask = await rasterMask(input.shapes, image.width, image.height, {
    invert: input.invert ?? false,
  });
  if (maskCoverage(mask) === 0)
    return {
      ok: false,
      error: { code: "EMPTY_MASK", message: "The mask covers no pixels." },
    };
  const edited = await applyMasked(image, mask, input.operation);
  return saveRevision(prisma, {
    userId: input.userId,
    assetId: input.assetId,
    fileName: pngName(current.asset.fileName, "edit"),
    baseRevision: input.baseRevision,
    png: await encodePng(edited),
  });
}

// Undo: make the revision before the current one current again.
export async function undoImageEdit(
  prisma: PrismaClient,
  input: { userId: string; assetId: string; baseRevision: number },
): Promise<Result<{ revision: number }, EditError>> {
  const revisions = await prisma.assetRevision.findMany({
    where: {
      assetId: input.assetId,
      asset: { project: { userId: input.userId } },
    },
    orderBy: { revision: "desc" },
    take: 2,
  });
  const [latest, previous] = revisions;
  if (!latest || !previous)
    return {
      ok: false,
      error: {
        code: "NOTHING_TO_UNDO",
        message: "There is no earlier revision.",
      },
    };
  // The file the current revision restored or replaced may itself be a
  // copy; the revision before it is what the user saw last.
  const result = await restoreAssetRevision(prisma, {
    userId: input.userId,
    assetId: input.assetId,
    revision: previous.revision,
    baseRevision: input.baseRevision,
  });
  return result.ok ? result : { ok: false, error: result.error };
}

const fileSha = async (storagePath: string) =>
  createHash("sha256")
    .update(await readFile(mediaPath(storagePath)))
    .digest("hex");

// Fase 14: the same adjustments on a batch. The originals stay on disk, and
// the report compares each original file with the hash recorded for it.
export async function adjustImageBatch(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetIds: readonly string[];
    adjustments: Partial<Adjustments>;
  },
) {
  const results = [];
  for (const assetId of [...new Set(input.assetIds)].slice(0, 50)) {
    const current = await currentImage(prisma, input.userId, assetId);
    if (!current) {
      results.push({
        assetId,
        ok: false as const,
        message: "Not an editable image.",
      });
      continue;
    }
    const original = await prisma.assetRevision.findFirstOrThrow({
      where: { assetId },
      orderBy: { revision: "asc" },
    });
    const edited = adjust(await decodeImage(current.bytes), input.adjustments);
    const saved = await saveRevision(prisma, {
      userId: input.userId,
      assetId,
      fileName: pngName(current.asset.fileName, "adjusted"),
      baseRevision: current.latest.revision,
      png: await encodePng(edited),
    });
    const originalOnDisk = await fileSha(original.storagePath).catch(
      () => null,
    );
    results.push({
      assetId,
      ok: saved.ok,
      message: saved.ok
        ? `Revision ${saved.value.revision}`
        : saved.error.message,
      originalSha256: original.sha256,
      originalIntact: originalOnDisk === original.sha256,
    });
  }
  return results;
}

// Fase 15: a new background; the product area is checked pixel for pixel.
export async function swapImageBackground(
  prisma: PrismaClient,
  input: {
    userId: string;
    assetId: string;
    baseRevision: number;
    colour: string;
    tolerance?: number;
  },
): Promise<
  Result<
    { revision: number; productShare: number; protectedHash: string },
    EditError
  >
> {
  const current = await currentImage(prisma, input.userId, input.assetId);
  if (!current)
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Choose a PNG, JPEG or WebP image.",
      },
    };
  const image = await decodeImage(current.bytes);
  const mask = autoProductMask(image, input.tolerance ?? 40);
  const productShare = maskCoverage(mask);
  if (productShare < 0.01 || productShare > 0.95)
    return {
      ok: false,
      error: {
        code: "NO_PRODUCT",
        message: "The product could not be told apart from the background.",
      },
    };
  const swapped = await replaceBackground(image, mask, {
    colour: input.colour,
  });
  const png = await encodePng(swapped);
  const before = regionHash(image, mask);
  if (regionHash(await decodeImage(png), mask) !== before)
    return {
      ok: false,
      error: {
        code: "PROTECTED_CHANGED",
        message: "The product area changed, so nothing was saved.",
      },
    };
  const saved = await saveRevision(prisma, {
    userId: input.userId,
    assetId: input.assetId,
    fileName: pngName(current.asset.fileName, "background"),
    baseRevision: input.baseRevision,
    png,
  });
  return saved.ok
    ? {
        ok: true,
        value: { ...saved.value, productShare, protectedHash: before },
      }
    : saved;
}

// Fase 16: try-on with authorised material only. The result is a new
// asset; garments that had to be stretched are flagged for review.
export async function tryOnGarments(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    personAssetId: string;
    garmentAssetIds: readonly string[];
    box: { x: number; y: number; width: number; height: number };
  },
) {
  const person = await currentImage(prisma, input.userId, input.personAssetId);
  if (!person || person.asset.projectId !== input.projectId)
    return {
      ok: false as const,
      message: "Choose a person photo from this project.",
    };
  if (person.asset.role !== "model-release")
    return {
      ok: false as const,
      message:
        "Mark the person photo as “Person photo (release on file)” first.",
    };
  const results = [];
  for (const garmentId of input.garmentAssetIds.slice(0, 4)) {
    const garment = await currentImage(prisma, input.userId, garmentId);
    if (
      !garment ||
      garment.asset.projectId !== input.projectId ||
      garment.asset.role !== "garment"
    ) {
      results.push({
        garmentId,
        ok: false as const,
        message: "Only garments marked “Garment cut-out” can be used.",
      });
      continue;
    }
    const placed = await placeGarment(
      await decodeImage(person.bytes),
      garment.bytes,
      input.box,
    );
    const saved = await saveAsset(prisma, {
      userId: input.userId,
      projectId: input.projectId,
      fileName: `try-on-${garment.asset.name.replace(/[^\w-]+/g, "-")}.png`,
      bytes: await encodePng(placed.image),
      kind: "IMAGE",
      ...(placed.needsReview ? { role: "needs-review" } : {}),
    });
    results.push({
      garmentId,
      ok: saved.ok,
      assetId: saved.ok ? saved.value.id : null,
      deformation: placed.deformation,
      needsReview: placed.needsReview,
      notes: placed.notes,
    });
  }
  return { ok: true as const, results };
}
