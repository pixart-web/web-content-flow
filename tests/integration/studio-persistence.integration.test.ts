import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

const mediaDir = mkdtempSync(join(tmpdir(), "studio-media-"));
process.env.MEDIA_DIR = mediaDir;

import { deleteAsset, saveAsset } from "../../src/server/assets/asset-service";
import {
  currentAssetRef,
  listAssetRevisions,
  replaceAssetFile,
  resolveAssetRef,
  restoreAssetRevision,
} from "../../src/server/assets/asset-revision-service";
import {
  createStudioDocument,
  listStudioRevisions,
  openStudioDocument,
  restoreStudioRevision,
  saveStudioRevision,
} from "../../src/server/studio/studio-document-service";

// D-2 (doc 61): asset revisions and versioned Studio documents against the
// real database, including the cross-Studio test of doc 62 §4.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "stp-owner";
const OTHER = "stp-other";
const PROJECT = "stp-project";
const OTHER_PROJECT = "stp-other-project";

const png = (n: number) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, n, n]);
const text = (s: string) => new TextEncoder().encode(s);

async function cleanup() {
  await prisma.project.deleteMany({
    where: { userId: { in: [OWNER, OTHER] } },
  });
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } });
}

async function upload(
  userId: string,
  projectId: string,
  bytes: Uint8Array,
  name = "a.png",
) {
  const saved = await saveAsset(prisma, {
    userId,
    projectId,
    fileName: name,
    bytes,
  });
  if (!saved.ok) throw new Error(saved.error.message);
  return saved.value.id;
}

beforeAll(async () => {
  await cleanup();
  await prisma.user.createMany({
    data: [
      { id: OWNER, email: "stp-owner@example.test" },
      { id: OTHER, email: "stp-other@example.test" },
    ],
  });
  for (const [id, userId] of [
    [PROJECT, OWNER],
    [OTHER_PROJECT, OTHER],
  ] as const)
    await prisma.project.create({
      data: {
        id,
        userId,
        name: "Cortiça",
        brandName: "Cortiça Viva",
        type: "Retail",
        status: "ACTIVE",
      },
    });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("asset revisions (fase 05)", () => {
  it("versions and restores a file without rewriting any revision", async () => {
    const assetId = await upload(OWNER, PROJECT, png(1));
    const first = await currentAssetRef(prisma, OWNER, assetId);
    expect(first?.revision).toBe(1);

    const replaced = await replaceAssetFile(prisma, {
      userId: OWNER,
      assetId,
      fileName: "a.png",
      bytes: png(2),
    });
    expect(replaced).toEqual({ ok: true, value: { revision: 2 } });
    const second = await currentAssetRef(prisma, OWNER, assetId);
    expect(second?.sha256).not.toBe(first?.sha256);
    const asset = await prisma.asset.findUniqueOrThrow({
      where: { id: assetId },
    });
    expect(asset.sha256).toBe(second?.sha256);

    const restored = await restoreAssetRevision(prisma, {
      userId: OWNER,
      assetId,
      revision: 1,
    });
    expect(restored).toEqual({ ok: true, value: { revision: 3 } });
    const third = await currentAssetRef(prisma, OWNER, assetId);
    expect(third?.sha256).toBe(first?.sha256);

    const revisions = await listAssetRevisions(prisma, OWNER, assetId);
    expect(revisions?.map((r) => [r.revision, r.source])).toEqual([
      [3, "RESTORE"],
      [2, "REPLACE"],
      [1, "UPLOAD"],
    ]);
    // The old reference still names exactly the old file.
    expect(await resolveAssetRef(prisma, OWNER, first!)).toMatchObject({
      revision: 1,
      sha256: first!.sha256,
    });
  });

  it("refuses the same file, a duplicate of another asset, and a stale concurrent replace", async () => {
    const assetId = await upload(OWNER, PROJECT, png(10));
    const otherId = await upload(OWNER, PROJECT, png(11));
    expect(otherId).not.toBe(assetId);
    const same = await replaceAssetFile(prisma, {
      userId: OWNER,
      assetId,
      fileName: "a.png",
      bytes: png(10),
    });
    expect(!same.ok && same.error.code).toBe("SAME_FILE");
    const dup = await replaceAssetFile(prisma, {
      userId: OWNER,
      assetId,
      fileName: "a.png",
      bytes: png(11),
    });
    expect(!dup.ok && dup.error.code).toBe("DUPLICATE");

    const results = await Promise.all(
      [12, 13].map((n) =>
        replaceAssetFile(prisma, {
          userId: OWNER,
          assetId,
          fileName: "a.png",
          bytes: png(n),
          baseRevision: 1,
        }),
      ),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const lost = results.find((r) => !r.ok);
    expect(lost && !lost.ok && lost.error.code).toBe("CONFLICT");
    // Both bytes landed on disk but only one revision was recorded.
    const revisions = await listAssetRevisions(prisma, OWNER, assetId);
    expect(revisions?.map((r) => r.revision)).toEqual([2, 1]);
  });

  it("keeps every revision away from another account", async () => {
    const assetId = await upload(OWNER, PROJECT, png(20));
    const ref = (await currentAssetRef(prisma, OWNER, assetId))!;
    expect(await currentAssetRef(prisma, OTHER, assetId)).toBeNull();
    expect(await listAssetRevisions(prisma, OTHER, assetId)).toBeNull();
    expect(await resolveAssetRef(prisma, OTHER, ref)).toBeNull();
    expect(
      await resolveAssetRef(prisma, OTHER, { ...ref, tenantId: OTHER }),
    ).toBeNull();
    const replace = await replaceAssetFile(prisma, {
      userId: OTHER,
      assetId,
      fileName: "a.png",
      bytes: png(21),
    });
    expect(!replace.ok && replace.error.code).toBe("NOT_FOUND");
    // A tampered hash does not resolve either.
    expect(
      await resolveAssetRef(prisma, OWNER, { ...ref, sha256: "0".repeat(64) }),
    ).toBeNull();
  });

  it("deletes the files of every revision except ones another asset still uses", async () => {
    const assetId = await upload(OWNER, PROJECT, text("first"), "notes.txt");
    await replaceAssetFile(prisma, {
      userId: OWNER,
      assetId,
      fileName: "notes.txt",
      bytes: text("second"),
    });
    const [rev2, rev1] = (await listAssetRevisions(prisma, OWNER, assetId))!;
    // Another asset now has revision 1's content as its current file.
    const keeperId = await upload(OWNER, PROJECT, text("first"), "copy.txt");
    const keeper = await prisma.asset.findUniqueOrThrow({
      where: { id: keeperId },
    });
    expect(keeper.storagePath).toBe(rev1!.storagePath);

    expect(await deleteAsset(prisma, OWNER, assetId)).toBe(true);
    expect(existsSync(join(mediaDir, rev2!.storagePath))).toBe(false);
    expect(existsSync(join(mediaDir, rev1!.storagePath))).toBe(true);
    expect(await prisma.assetRevision.count({ where: { assetId } })).toBe(0);
  });
});

describe("versioned Studio documents", () => {
  const cinemaBody = (frames: number) => ({
    schemaVersion: 1,
    fps: [25, 1],
    scenes: [{ id: "s1", clips: [{ asset: "a1", start: 0, frames }] }],
  });

  it("saves, refuses a stale save, restores, and keeps every revision", async () => {
    const assetId = await upload(OWNER, PROJECT, png(30));
    const ref = (await currentAssetRef(prisma, OWNER, assetId))!;
    const created = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "CINEMA",
      title: "Filme de lançamento",
      body: cinemaBody(125),
      manifest: { a1: ref },
    });
    if (!created.ok) throw new Error(created.error.message);
    const id = created.value.id;

    const saved = await saveStudioRevision(prisma, {
      userId: OWNER,
      documentId: id,
      baseRevision: 1,
      body: cinemaBody(250),
      manifest: { a1: ref },
    });
    expect(saved).toEqual({ ok: true, value: { revision: 2 } });
    const stale = await saveStudioRevision(prisma, {
      userId: OWNER,
      documentId: id,
      baseRevision: 1,
      body: cinemaBody(50),
      manifest: { a1: ref },
    });
    expect(!stale.ok && stale.error.code).toBe("CONFLICT");

    const restored = await restoreStudioRevision(prisma, {
      userId: OWNER,
      documentId: id,
      revision: 1,
      baseRevision: 2,
    });
    expect(restored).toEqual({ ok: true, value: { revision: 3 } });
    const opened = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: id,
    });
    expect(opened?.revision).toBe(3);
    expect(opened?.opened).toEqual({ status: "ok", document: cinemaBody(125) });
    expect(opened?.readiness).toEqual({ ready: true, pinned: [ref] });
    const history = await listStudioRevisions(prisma, OWNER, id);
    expect(history?.map((r) => r.revision)).toEqual([3, 2, 1]);
    const second = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: id,
      revision: 2,
    });
    expect(second?.opened).toEqual({ status: "ok", document: cinemaBody(250) });
  });

  it("refuses invalid bodies and manifests that pin another account's asset", async () => {
    const foreignAsset = await upload(OTHER, OTHER_PROJECT, png(40));
    const foreignRef = (await currentAssetRef(prisma, OTHER, foreignAsset))!;
    const invalid = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "CINEMA",
      title: "X",
      body: {
        schemaVersion: 1,
        fps: [25, 1],
        scenes: [{ id: "s1", clips: [{ asset: "a1", start: 0, frames: 2.5 }] }],
      },
    });
    expect(!invalid.ok && invalid.error.code).toBe("VALIDATION");
    for (const ref of [foreignRef, { ...foreignRef, tenantId: OWNER }]) {
      const smuggled = await createStudioDocument(prisma, {
        userId: OWNER,
        projectId: PROJECT,
        kind: "CINEMA",
        title: "X",
        body: cinemaBody(10),
        manifest: { a1: ref },
      });
      expect(!smuggled.ok && smuggled.error.code).toBe("VALIDATION");
    }
    const elsewhere = await createStudioDocument(prisma, {
      userId: OTHER,
      projectId: PROJECT,
      kind: "CINEMA",
      title: "X",
      body: cinemaBody(10),
    });
    expect(!elsewhere.ok && elsewhere.error.code).toBe("NOT_FOUND");
  });

  it("blocks export once a pinned asset is deleted, and stays private to its owner", async () => {
    const assetId = await upload(OWNER, PROJECT, png(50));
    const ref = (await currentAssetRef(prisma, OWNER, assetId))!;
    const created = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "CINEMA",
      title: "Curta",
      body: cinemaBody(25),
      manifest: { a1: ref },
    });
    if (!created.ok) throw new Error(created.error.message);
    await deleteAsset(prisma, OWNER, assetId);
    const opened = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: created.value.id,
    });
    expect(opened?.readiness).toEqual({
      ready: false,
      missing: ["a1"],
      foreign: [],
    });
    expect(
      await openStudioDocument(prisma, {
        userId: OTHER,
        documentId: created.value.id,
      }),
    ).toBeNull();
  });
});

describe("cross-Studio test (doc 62 §4)", () => {
  it("one image in a Cinema scene and a Website banner: new revision, banner-only update, other account refused", async () => {
    // 1. Image a1 in the first scene and in the banner.
    const assetId = await upload(OWNER, PROJECT, png(60));
    const rev1 = (await currentAssetRef(prisma, OWNER, assetId))!;
    const cinema = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "CINEMA",
      title: "Vídeo",
      body: {
        schemaVersion: 1,
        fps: [25, 1],
        scenes: [
          { id: "abertura", clips: [{ asset: "a1", start: 0, frames: 125 }] },
        ],
      },
      manifest: { a1: rev1 },
    });
    const websiteBody = {
      schemaVersion: 1,
      pages: [
        {
          id: "home",
          path: "/",
          sections: [
            { id: "hero", type: "banner", image: "a1", heading: "Cortiça" },
          ],
        },
      ],
    };
    const website = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "WEBSITE",
      title: "Site",
      body: websiteBody,
      manifest: { a1: rev1 },
    });
    if (!cinema.ok || !website.ok) throw new Error("create failed");

    // 2. A new revision of the image; both documents still pin revision 1.
    await replaceAssetFile(prisma, {
      userId: OWNER,
      assetId,
      fileName: "a.png",
      bytes: png(61),
    });
    const rev2 = (await currentAssetRef(prisma, OWNER, assetId))!;
    expect(rev2.revision).toBe(2);
    for (const id of [cinema.value.id, website.value.id]) {
      const opened = await openStudioDocument(prisma, {
        userId: OWNER,
        documentId: id,
      });
      expect(opened?.readiness).toEqual({ ready: true, pinned: [rev1] });
    }

    // 3. Only the banner moves to revision 2; the video keeps revision 1.
    const updated = await saveStudioRevision(prisma, {
      userId: OWNER,
      documentId: website.value.id,
      baseRevision: 1,
      body: websiteBody,
      manifest: { a1: rev2 },
    });
    expect(updated.ok).toBe(true);
    const site = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: website.value.id,
    });
    const video = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: cinema.value.id,
    });
    expect(site?.readiness).toEqual({ ready: true, pinned: [rev2] });
    expect(video?.readiness).toEqual({ ready: true, pinned: [rev1] });

    // 4. Another account is refused: no document, no asset revision.
    expect(
      await openStudioDocument(prisma, {
        userId: OTHER,
        documentId: cinema.value.id,
      }),
    ).toBeNull();
    expect(
      await resolveAssetRef(prisma, OTHER, { ...rev1, tenantId: OTHER }),
    ).toBeNull();
    const reuse = await createStudioDocument(prisma, {
      userId: OTHER,
      projectId: OTHER_PROJECT,
      kind: "WEBSITE",
      title: "Cópia",
      body: websiteBody,
      manifest: { a1: { ...rev1, tenantId: OTHER } },
    });
    expect(!reuse.ok && reuse.error.code).toBe("VALIDATION");
  });

  it("step 5: an unknown document version is returned untouched, not rewritten", async () => {
    const created = await createStudioDocument(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      kind: "WEBSITE",
      title: "Futuro",
      body: { schemaVersion: 1, pages: [] },
    });
    if (!created.ok) throw new Error(created.error.message);
    const future = { schemaVersion: 2, pages: [], layout: "grid" };
    await prisma.studioDocumentRevision.update({
      where: {
        documentId_revision: { documentId: created.value.id, revision: 1 },
      },
      data: { body: future, schemaVersion: 2 },
    });
    const opened = await openStudioDocument(prisma, {
      userId: OWNER,
      documentId: created.value.id,
    });
    expect(opened?.opened).toEqual({
      status: "unsupported_version",
      version: 2,
      raw: future,
    });
    const stored = await prisma.studioDocumentRevision.findUniqueOrThrow({
      where: {
        documentId_revision: { documentId: created.value.id, revision: 1 },
      },
    });
    expect(stored.body).toEqual(future);
  });
});
