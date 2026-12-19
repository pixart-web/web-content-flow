import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

import { createJobOnce } from "../../src/server/services/job-idempotency";

// The generation services (website, social, ads, video, copy, calendar,
// repurpose, batches, transformations) all create their job through
// createJobOnce. Against the real database: identical concurrent creates
// get one job and no error (without the helper the create case fails with
// P2002 every run). The upsert case passed even without the helper in local
// runs, as Prisma retries a conflicting upsert itself; it stays as a
// regression check, and the helper is the backstop when that retry loses.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "jio-owner";
const PROJECT = "jio-project";

async function cleanup() {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
}

const data = (idempotencyKey: string) => ({
  projectId: PROJECT,
  scopeType: "MODULE" as const,
  module: "WEBSITE" as const,
  status: "QUEUED" as const,
  idempotencyKey,
  request: { kind: "TEST" },
});

beforeAll(async () => {
  await cleanup();
  await prisma.user.create({
    data: { id: OWNER, email: "jio-owner@example.test" },
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Oficina",
      brandName: "Oficina Central",
      type: "Local business",
      status: "ACTIVE",
    },
  });
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

describe("createJobOnce against the database", () => {
  it("gives concurrent identical creates one job", async () => {
    const key = { projectId: PROJECT, idempotencyKey: "jio:create" };
    const results = await Promise.all(
      Array.from({ length: 16 }, () =>
        createJobOnce(prisma, key, () =>
          prisma.generationJob.create({ data: data(key.idempotencyKey) }),
        ),
      ),
    );
    expect(new Set(results.map((job) => job.id)).size).toBe(1);
    await expect(prisma.generationJob.count({ where: key })).resolves.toBe(1);
  });

  it("gives concurrent identical upserts one job", async () => {
    const key = { projectId: PROJECT, idempotencyKey: "jio:upsert" };
    const results = await Promise.all(
      Array.from({ length: 16 }, () =>
        createJobOnce(prisma, key, () =>
          prisma.generationJob.upsert({
            where: { projectId_idempotencyKey: key },
            update: {},
            // Nested steps, as the services create them.
            create: {
              ...data(key.idempotencyKey),
              steps: { create: [{ key: "plan", label: "Plan", ordinal: 0 }] },
            },
          }),
        ),
      ),
    );
    expect(new Set(results.map((job) => job.id)).size).toBe(1);
    await expect(prisma.generationJob.count({ where: key })).resolves.toBe(1);
  });
});
