import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

import { queueContentTransformation } from "../../src/server/services/content-transformation-service";

// Regression for the E2E "blocks a second run" check, which depended on the
// worker being slower than a page reload (fails on fast machines). The block
// and the idempotency of a queued transformation are asserted here, at the
// service, with no worker running. Self-contained data, removed afterwards.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "ctr-owner";
const OTHER = "ctr-other-owner";
const PROJECT = "ctr-project";
let itemId: string;
let versionId: string;

const translate = { kind: "TRANSLATE", targetLanguage: "pt-PT" };

async function cleanup() {
  await prisma.project.deleteMany({
    where: { userId: { in: [OWNER, OTHER] } },
  });
  await prisma.user.deleteMany({ where: { id: { in: [OWNER, OTHER] } } });
}

beforeAll(async () => {
  await cleanup();
  await prisma.user.createMany({
    data: [
      { id: OWNER, email: "ctr-owner@example.test" },
      { id: OTHER, email: "ctr-other@example.test" },
    ],
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Padaria",
      brandName: "Padaria do Bairro",
      type: "Local business",
      status: "ACTIVE",
    },
  });
  const brandProfile = await prisma.brandProfile.create({
    data: { projectId: PROJECT },
  });
  const brandVersion = await prisma.brandProfileVersion.create({
    data: {
      brandProfileId: brandProfile.id,
      versionNumber: 1,
      schemaVersion: "1",
      snapshot: {},
      source: "MANUAL_EDIT",
      provenance: {},
    },
  });
  await prisma.project.update({
    where: { id: PROJECT },
    data: { currentBrandProfileVersionId: brandVersion.id },
  });
  const item = await prisma.contentItem.create({
    data: {
      projectId: PROJECT,
      module: "COPY",
      type: "MARKETING_EMAIL",
      title: "Abertura às 6h",
      sourceBrandProfileVersionId: brandVersion.id,
    },
  });
  const version = await prisma.contentItemVersion.create({
    data: {
      contentItemId: item.id,
      versionNumber: 1,
      schemaVersion: "1",
      snapshot: { subject: "Pão quente às 6h" },
      source: "MANUAL_EDIT",
      brandProfileVersionId: brandVersion.id,
      provenance: {},
    },
  });
  await prisma.contentItem.update({
    where: { id: item.id },
    data: { currentVersionId: version.id },
  });
  itemId = item.id;
  versionId = version.id;
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("content transformation queue", () => {
  it("queues one job and refuses a second run while it is active", async () => {
    const first = await queueContentTransformation({
      userId: OWNER,
      itemId,
      expectedCurrentVersionId: versionId,
      transformation: translate,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const job = await prisma.generationJob.findUniqueOrThrow({
      where: { id: first.value.jobId },
    });
    expect(job).toMatchObject({
      status: "QUEUED",
      scopeType: "CONTENT_ITEM",
      scopeId: itemId,
    });

    for (const transformation of [translate, { kind: "SHORTEN" }]) {
      const second = await queueContentTransformation({
        userId: OWNER,
        itemId,
        expectedCurrentVersionId: versionId,
        transformation,
      });
      expect(second).toEqual({
        ok: false,
        error: {
          code: "CONFLICT",
          message: "Wait for the current generation on this item to finish.",
        },
      });
    }
    expect(
      await prisma.generationJob.count({ where: { scopeId: itemId } }),
    ).toBe(1);
  });

  it("allows a new run once the previous one has finished", async () => {
    await prisma.generationJob.updateMany({
      where: { scopeId: itemId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    const next = await queueContentTransformation({
      userId: OWNER,
      itemId,
      expectedCurrentVersionId: versionId,
      transformation: { kind: "PROOFREAD" },
    });
    expect(next.ok).toBe(true);
  });

  it("returns the same job for two identical requests sent at once", async () => {
    await prisma.generationJob.updateMany({
      where: { scopeId: itemId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    const request = {
      userId: OWNER,
      itemId,
      expectedCurrentVersionId: versionId,
      transformation: { kind: "REWRITE", note: "double click" },
    };
    const results = await Promise.all(
      Array.from({ length: 4 }, () => queueContentTransformation(request)),
    );
    const jobIds = new Set<string>();
    for (const result of results) {
      // Each request either gets the one job or a clean conflict; never a throw.
      if (result.ok) jobIds.add(result.value.jobId);
      else expect(result.error.code).toBe("CONFLICT");
    }
    expect(jobIds.size).toBe(1);
    expect(
      await prisma.generationJob.count({
        where: { scopeId: itemId, status: "QUEUED" },
      }),
    ).toBe(1);
  });

  it("does not reveal or queue another owner's item", async () => {
    const foreign = await queueContentTransformation({
      userId: OTHER,
      itemId,
      expectedCurrentVersionId: versionId,
      transformation: translate,
    });
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.error.code).toBe("NOT_FOUND");
  });
});
