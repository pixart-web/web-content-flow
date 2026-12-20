import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));
process.env.MEDIA_DIR = mkdtempSync(join(tmpdir(), "image-studio-"));

import { saveAsset } from "../../src/server/assets/asset-service";
import {
  adjustImageBatch,
  editImageWithMask,
  swapImageBackground,
  tryOnGarments,
  undoImageEdit,
} from "../../src/server/image/image-edit-service";
import {
  autoProductMask,
  decodeImage,
  regionHash,
} from "../../src/server/image/image-ops";
import { mediaPath } from "../../src/server/video/media-store";

// Fases 13 a 16 (doc 61) against the real database and files.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});
const OWNER = "img-owner";
const PROJECT = "img-project";

const sha = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const svgPng = (svg: string) => sharp(Buffer.from(svg)).png().toBuffer();
const photo = (seed: string) =>
  svgPng(
    `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="100%" height="100%" fill="${seed}"/><circle cx="80" cy="60" r="30" fill="#FDE68A"/><rect x="10" y="10" width="40" height="20" fill="#111827"/></svg>`,
  );

async function add(fileName: string, bytes: Uint8Array, role?: string) {
  const saved = await saveAsset(prisma, {
    userId: OWNER,
    projectId: PROJECT,
    fileName,
    bytes,
    kind: "IMAGE",
    ...(role ? { role } : {}),
  });
  if (!saved.ok) throw new Error(saved.error.message);
  return saved.value.id;
}
const currentFile = async (assetId: string) => {
  const latest = await prisma.assetRevision.findFirstOrThrow({
    where: { assetId },
    orderBy: { revision: "desc" },
  });
  return { latest, bytes: readFileSync(mediaPath(latest.storagePath)) };
};

beforeAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.user.create({
    data: { id: OWNER, email: "img-owner@example.test" },
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Images",
      brandName: "Images",
      type: "Business",
      status: "ACTIVE",
    },
  });
});
afterAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.$disconnect();
});

describe("advanced image editor (fase 13)", () => {
  it("edits a mask and undo puts the original back", async () => {
    const original = await photo("#3B82F6");
    const assetId = await add("beach.png", original);
    const edited = await editImageWithMask(prisma, {
      userId: OWNER,
      assetId,
      baseRevision: 1,
      shapes: [{ type: "ellipse", cx: 0.5, cy: 0.5, rx: 0.2, ry: 0.25 }],
      operation: { type: "fill", colour: "#10B981" },
    });
    expect(edited).toEqual({ ok: true, value: { revision: 2 } });
    expect(sha((await currentFile(assetId)).bytes)).not.toBe(sha(original));
    const stale = await undoImageEdit(prisma, {
      userId: OWNER,
      assetId,
      baseRevision: 1,
    });
    expect(stale.ok).toBe(false);
    const undone = await undoImageEdit(prisma, {
      userId: OWNER,
      assetId,
      baseRevision: 2,
    });
    expect(undone).toEqual({ ok: true, value: { revision: 3 } });
    const restored = await currentFile(assetId);
    expect(restored.latest.sha256).toBe(sha(original));
    expect(sha(restored.bytes)).toBe(sha(original));
  });
});

describe("photography batch (fase 14)", () => {
  it("adjusts a batch and the originals still match their hashes", async () => {
    const bytes = await Promise.all(
      ["#EF4444", "#22C55E", "#6366F1"].map(photo),
    );
    const ids = [];
    for (const [index, file] of bytes.entries())
      ids.push(await add(`batch-${index}.png`, file));
    const report = await adjustImageBatch(prisma, {
      userId: OWNER,
      assetIds: ids,
      adjustments: { warmth: 0.4, contrast: 0.15 },
    });
    expect(report).toHaveLength(3);
    for (const [index, entry] of report.entries()) {
      expect(entry.ok).toBe(true);
      expect(entry.originalIntact).toBe(true);
      expect(entry.originalSha256).toBe(sha(bytes[index]!));
      const now = await currentFile(ids[index]!);
      expect(now.latest.revision).toBe(2);
      expect(now.latest.sha256).not.toBe(sha(bytes[index]!));
    }
    const foreign = await adjustImageBatch(prisma, {
      userId: "someone-else",
      assetIds: ids,
      adjustments: { warmth: 1 },
    });
    expect(foreign.every((entry) => !entry.ok)).toBe(true);
  });
});

describe("product photography (fase 15)", () => {
  it("swaps the background and keeps the protected product area intact", async () => {
    const product = await svgPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="100%" height="100%" fill="#F5F5F5"/><rect x="60" y="40" width="80" height="120" rx="12" fill="#7C2D12"/><text x="100" y="105" text-anchor="middle" font-size="22" fill="#FDE68A">OIL</text></svg>`,
    );
    const assetId = await add("bottle.png", product);
    const before = await decodeImage(product);
    const mask = autoProductMask(before);
    const swapped = await swapImageBackground(prisma, {
      userId: OWNER,
      assetId,
      baseRevision: 1,
      colour: "#0F172A",
    });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    const after = await decodeImage((await currentFile(assetId)).bytes);
    expect(regionHash(after, mask)).toBe(regionHash(before, mask));
    expect(regionHash(after, mask)).toBe(swapped.value.protectedHash);
    expect(Array.from(after.data.subarray(0, 3))).toEqual([0x0f, 0x17, 0x2a]);
  });
});

describe("virtual try-on (fase 16)", () => {
  it("tries two authorised garments and flags the deformed one; refuses unauthorised material", async () => {
    const person = await photo("#E5E7EB");
    const shirt = await sharp({
      create: { width: 80, height: 60, channels: 4, background: "#2563EB" },
    })
      .png()
      .toBuffer();
    const scarf = await sharp({
      create: { width: 20, height: 120, channels: 4, background: "#DB2777" },
    })
      .png()
      .toBuffer();
    const unmarked = await add("person-unmarked.png", await photo("#D1D5DB"));
    const personId = await add("person.png", person, "model-release");
    const shirtId = await add("shirt.png", shirt, "garment");
    const scarfId = await add("scarf.png", scarf, "garment");
    const otherId = await add("poster.png", await photo("#FBBF24"));
    const box = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }; // 80x60
    expect(
      (
        await tryOnGarments(prisma, {
          userId: OWNER,
          projectId: PROJECT,
          personAssetId: unmarked,
          garmentAssetIds: [shirtId],
          box,
        })
      ).ok,
    ).toBe(false);
    const result = await tryOnGarments(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      personAssetId: personId,
      garmentAssetIds: [shirtId, scarfId, otherId],
      box,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [shirtTry, scarfTry, other] = result.results;
    expect(shirtTry).toMatchObject({ ok: true, needsReview: false });
    expect(scarfTry).toMatchObject({ ok: true, needsReview: true });
    expect(other).toMatchObject({ ok: false });
    const flagged = await prisma.asset.findUniqueOrThrow({
      where: { id: (scarfTry as { assetId: string }).assetId },
    });
    expect(flagged.role).toBe("needs-review");
  });
});
