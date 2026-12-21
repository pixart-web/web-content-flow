import { PrismaPg } from "@prisma/adapter-pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { BrandProfileSchema } from "../../src/domain/brand-profile/brand-profile-schema";
import { PrismaClient } from "../../src/generated/prisma/client";
import { MockProvider } from "../../src/server/ai/providers/mock-provider";
import type * as JobEngine from "../../src/server/jobs/job-engine";
import type * as GenerationWorker from "../../src/workers/generation-worker";
import { validBrief } from "../fixtures/phase-2";
import {
  createOwnProject,
  type OwnProject,
} from "../support/own-project-fixture";

vi.mock("server-only", () => ({}));

// Fase 04 (doc 61): cancel a job and restart the queue without duplicating
// results — for text jobs (GenerationJob) through the common engine.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

let own: OwnProject;
let engine: typeof JobEngine;
let worker: typeof GenerationWorker;

beforeAll(async () => {
  own = await createOwnProject(prisma, "jobcancel");
  // The transformation reads the Brand Profile: give the project a valid one.
  const profile = await new MockProvider().generateStructured(
    {
      input: validBrief,
      requestId: "jobcancel-profile",
      model: "mock-brand-profile-v1",
      promptVersion: "brand-profile-1.0",
      schemaVersion: "1.0",
      timeoutMs: 1000,
    },
    BrandProfileSchema,
  );
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: own.projectId },
  });
  await prisma.brandProfileVersion.update({
    where: { id: project.currentBrandProfileVersionId! },
    data: { snapshot: profile.data as object },
  });
  engine = await import("../../src/server/jobs/job-engine");
  worker = await import("../../src/workers/generation-worker");
});
afterAll(async () => {
  await own.remove();
  await prisma.$disconnect();
});
// Other suites' leftovers must not be leased by these tests.
beforeEach(async () => {
  await prisma.generationJob.updateMany({
    where: { status: "QUEUED", projectId: { not: own.projectId } },
    data: { availableAt: new Date(Date.now() + 3_600_000) },
  });
});

async function queueTransform(key: string) {
  const item = await prisma.contentItem.findUniqueOrThrow({
    where: { id: own.socialItemId },
  });
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: own.projectId },
  });
  return prisma.generationJob.create({
    data: {
      projectId: own.projectId,
      scopeType: "CONTENT_ITEM",
      scopeId: item.id,
      module: "SOCIAL",
      status: "QUEUED",
      mode: "MOCK",
      idempotencyKey: key,
      request: {
        kind: "CONTENT_TRANSFORM",
        itemId: item.id,
        expectedCurrentVersionId: item.currentVersionId,
        brandProfileVersionId: project.currentBrandProfileVersionId,
        actorUserId: own.userId,
        transformation: { kind: "SHORTEN" },
      },
      steps: {
        create: [
          { key: "prepare", label: "Preparing", ordinal: 0 },
          { key: "generate", label: "Transforming", ordinal: 1 },
          { key: "validate", label: "Validating", ordinal: 2 },
          { key: "save", label: "Saving", ordinal: 3 },
        ],
      },
    },
  });
}

const versionsOf = () =>
  prisma.contentItemVersion.count({
    where: { contentItemId: own.socialItemId },
  });

// A client that cancels the job the moment the worker writes `status`,
// standing in for a user pressing Cancel at that point of the run.
function cancelWhen(jobId: string, status: string) {
  let outcome: string | null = null;
  const client = prisma.$extends({
    query: {
      generationJob: {
        async update({ args, query }) {
          const data = args.data as { status?: unknown };
          if (args.where.id === jobId && data.status === status && !outcome)
            outcome = await engine.cancelJob(prisma, {
              userId: own.userId,
              ref: { kind: "generation", id: jobId },
            });
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
  return { client, outcome: () => outcome };
}

describe("cancelling text jobs (fase 04)", () => {
  it("runs the transformation when nobody cancels it", async () => {
    const before = await versionsOf();
    const job = await queueTransform("cancel-baseline");
    await expect(worker.processNextJob(prisma)).resolves.toBe(true);
    expect(
      (await prisma.generationJob.findUniqueOrThrow({ where: { id: job.id } }))
        .status,
    ).toBe("COMPLETED");
    expect(await versionsOf()).toBe(before + 1);
  });

  it("stops a waiting job at once and never runs it", async () => {
    const before = await versionsOf();
    const job = await queueTransform("cancel-queued");
    await expect(
      engine.cancelJob(prisma, {
        userId: own.userId,
        ref: { kind: "generation", id: job.id },
      }),
    ).resolves.toBe("CANCELLED");
    await worker.processNextJob(prisma);
    const after = await prisma.generationJob.findUniqueOrThrow({
      where: { id: job.id },
      include: { steps: true },
    });
    expect(after.status).toBe("CANCELLED");
    expect(after.attempt).toBe(0);
    expect(after.steps.every((step) => step.status === "CANCELLED")).toBe(true);
    expect(await versionsOf()).toBe(before);
  });

  it("stops a running job before it saves, with no version and no activity", async () => {
    const before = await versionsOf();
    const job = await queueTransform("cancel-running");
    const trap = cancelWhen(job.id, "SAVING");
    await expect(worker.processNextJob(trap.client)).resolves.toBe(true);
    expect(trap.outcome()).toBe("CANCEL_REQUESTED");
    const after = await prisma.generationJob.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(after).toMatchObject({
      status: "CANCELLED",
      safeErrorCode: "CANCELLED",
      leaseToken: null,
    });
    expect(await versionsOf()).toBe(before);
    expect(
      await prisma.activityEvent.count({
        where: {
          kind: "content.transformed",
          metadata: { path: ["jobId"], equals: job.id },
        },
      }),
    ).toBe(0);
  });

  it("keeps the result of a job that had already saved when the cancel arrived", async () => {
    const before = await versionsOf();
    const job = await queueTransform("cancel-too-late");
    const trap = cancelWhen(job.id, "COMPLETED");
    await worker.processNextJob(trap.client);
    expect(trap.outcome()).toBe("CANCEL_REQUESTED");
    const after = await prisma.generationJob.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(after.status).toBe("COMPLETED");
    expect(after.cancelRequestedAt).not.toBeNull();
    expect(await versionsOf()).toBe(before + 1);
    await expect(
      engine.cancelJob(prisma, {
        userId: own.userId,
        ref: { kind: "generation", id: job.id },
      }),
    ).resolves.toBe("ALREADY_FINISHED");
  });

  it("does not run a cancelled job again when the queue restarts", async () => {
    const before = await versionsOf();
    const job = await queueTransform("cancel-restart");
    // A worker leased it, the user cancelled, and the worker died.
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: "RUNNING",
        attempt: 1,
        leaseToken: "dead-worker-token",
        leaseOwner: "dead-worker",
        leaseExpiresAt: new Date(Date.now() - 1_000),
        cancelRequestedAt: new Date(),
      },
    });
    await worker.reconcileExpiredLeases(prisma);
    await worker.processNextJob(prisma);
    const after = await prisma.generationJob.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(after).toMatchObject({
      status: "CANCELLED",
      attempt: 1,
      leaseToken: null,
    });
    expect(await versionsOf()).toBe(before);
  });

  it("requeues an expired job nobody cancelled, and runs it exactly once", async () => {
    const before = await versionsOf();
    const job = await queueTransform("restart-no-cancel");
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: "RUNNING",
        attempt: 1,
        leaseToken: "dead-worker-token-2",
        leaseOwner: "dead-worker",
        leaseExpiresAt: new Date(Date.now() - 1_000),
      },
    });
    await worker.processNextJob(prisma);
    await worker.processNextJob(prisma);
    expect(
      (await prisma.generationJob.findUniqueOrThrow({ where: { id: job.id } }))
        .status,
    ).toBe("COMPLETED");
    expect(await versionsOf()).toBe(before + 1);
  });

  it("cancels a parent and its waiting children, and settles the parent", async () => {
    const parent = await prisma.generationJob.create({
      data: {
        projectId: own.projectId,
        scopeType: "MODULE",
        module: "ADS",
        status: "RUNNING",
        mode: "MOCK",
        idempotencyKey: "cancel-parent",
        request: { kind: "ADS_MODULE" },
        steps: {
          create: [
            { key: "assets", label: "Assets", ordinal: 0, status: "RUNNING" },
          ],
        },
      },
    });
    for (const index of [1, 2])
      await prisma.generationJob.create({
        data: {
          projectId: own.projectId,
          parentJobId: parent.id,
          scopeType: "MODULE",
          module: "ADS",
          status: "QUEUED",
          mode: "MOCK",
          // Not leasable by this suite's other tests.
          availableAt: new Date(Date.now() + 3_600_000),
          idempotencyKey: `cancel-child-${index}`,
          request: { kind: "ADS_ITEM" },
        },
      });
    await expect(
      engine.cancelJob(prisma, {
        userId: own.userId,
        ref: { kind: "generation", id: parent.id },
      }),
    ).resolves.toBe("CANCEL_REQUESTED");
    const jobs = await prisma.generationJob.findMany({
      where: { OR: [{ id: parent.id }, { parentJobId: parent.id }] },
      include: { steps: true },
    });
    expect(jobs.map((job) => job.status)).toEqual([
      "CANCELLED",
      "CANCELLED",
      "CANCELLED",
    ]);
    expect(jobs.find((job) => job.id === parent.id)!.steps[0]!.status).toBe(
      "CANCELLED",
    );
  });

  it("refuses to cancel another account's job", async () => {
    const job = await queueTransform("cancel-foreign");
    await expect(
      engine.cancelJob(prisma, {
        userId: "someone-else",
        ref: { kind: "generation", id: job.id },
      }),
    ).resolves.toBe("NOT_FOUND");
    expect(
      (await prisma.generationJob.findUniqueOrThrow({ where: { id: job.id } }))
        .status,
    ).toBe("QUEUED");
    await prisma.generationJob.delete({ where: { id: job.id } });
  });
});

describe("one engine over both job tables (D-8)", () => {
  it("lists text jobs and renders in the contract's vocabulary and cancels a render", async () => {
    const render = await prisma.videoRender.create({
      data: {
        projectId: own.projectId,
        provider: "comfyui",
        model: "wan2.2-ti2v-5b",
        label: "Scene 1",
        prompt: "A city at dawn",
        params: {},
        status: "QUEUED",
      },
    });
    const jobs = await engine.listProjectJobs(prisma, {
      userId: own.userId,
      projectId: own.projectId,
    });
    expect(jobs.find((job) => job.ref.id === render.id)).toMatchObject({
      ref: { kind: "video-render" },
      status: "QUEUED",
    });
    const completed = jobs.find(
      (job) =>
        job.ref.kind === "generation" && job.sourceStatus === "COMPLETED",
    );
    expect(completed?.status).toBe("SUCCEEDED");
    expect(
      await engine.listProjectJobs(prisma, {
        userId: "someone-else",
        projectId: own.projectId,
      }),
    ).toEqual([]);

    await expect(
      engine.cancelJob(prisma, {
        userId: own.userId,
        ref: { kind: "video-render", id: render.id },
      }),
    ).resolves.toBe("CANCELLED");
    await expect(
      engine.cancelJob(prisma, {
        userId: own.userId,
        ref: { kind: "video-render", id: render.id },
      }),
    ).resolves.toBe("ALREADY_FINISHED");
  });

  it("maps every status of both tables onto the Job contract", () => {
    expect(
      [
        "PREPARING",
        "QUEUED",
        "RUNNING",
        "VALIDATING",
        "SAVING",
        "PARTIAL",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
      ].map((status) => engine.contractStatus("generation", status)),
    ).toEqual([
      "QUEUED",
      "QUEUED",
      "RUNNING",
      "RUNNING",
      "RUNNING",
      "SUCCEEDED",
      "SUCCEEDED",
      "FAILED",
      "CANCELLED",
    ]);
    expect(engine.contractStatus("video-render", "SUCCEEDED")).toBe(
      "SUCCEEDED",
    );
    expect(() => engine.contractStatus("video-render", "COMPLETED")).toThrow();
  });
});
