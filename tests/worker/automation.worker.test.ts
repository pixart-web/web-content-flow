import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const projectId = "phase2-success";
let userId: string;
let itemId: string;

async function clean() {
  await prisma.workflowRule.deleteMany({ where: { projectId } });
  await prisma.scheduledTask.deleteMany({ where: { projectId } });
  await prisma.notification.deleteMany({ where: { projectId } });
  await prisma.activityEvent.deleteMany({
    where: { projectId, kind: { in: ["automation.rule", "automation.task"] } },
  });
  await prisma.generationJob.deleteMany({
    where: { projectId, idempotencyKey: { startsWith: "batch:" } },
  });
}

beforeAll(async () => {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
  });
  userId = project.userId;
  const item = await prisma.contentItem.findFirstOrThrow({
    where: { projectId, module: "COPY", NOT: { type: "FOUNDATION_COPY" } },
    orderBy: { createdAt: "asc" },
  });
  itemId = item.id;
  await clean();
  await prisma.contentItem.update({
    where: { id: itemId },
    data: { status: "DRAFT", dueDate: null },
  });
});

afterAll(async () => {
  await clean();
  await prisma.$disconnect();
});

describe("workflow rules", () => {
  it("notify and set a due date when content is approved", async () => {
    await prisma.workflowRule.createMany({
      data: [
        {
          projectId,
          name: "Tell me",
          trigger: "STATUS_CHANGED",
          action: "NOTIFY",
          config: { toStatus: "APPROVED" },
        },
        {
          projectId,
          name: "Due soon",
          trigger: "STATUS_CHANGED",
          module: "COPY",
          action: "SET_DUE_DATE",
          config: { toStatus: "APPROVED", days: 2 },
        },
        {
          projectId,
          name: "Social only",
          trigger: "STATUS_CHANGED",
          module: "SOCIAL",
          action: "NOTIFY",
          config: { toStatus: "APPROVED" },
        },
      ],
    });
    const { changeContentStatus } =
      await import("../../src/server/services/content-workflow-service");
    const result = await changeContentStatus(prisma, {
      userId,
      itemId,
      expectedStatus: "DRAFT",
      status: "APPROVED",
    });
    expect(result.ok).toBe(true);
    const [item, notifications, runs] = await Promise.all([
      prisma.contentItem.findUniqueOrThrow({ where: { id: itemId } }),
      prisma.notification.findMany({ where: { projectId } }),
      prisma.activityEvent.findMany({
        where: { projectId, kind: "automation.rule" },
      }),
    ]);
    expect(item.dueDate).not.toBeNull();
    expect(
      Math.round((item.dueDate!.getTime() - Date.now()) / 86_400_000),
    ).toBeGreaterThanOrEqual(1);
    expect(notifications).toHaveLength(1);
    expect(notifications[0]!.href).toContain(`/content/copy/${itemId}`);
    expect(runs).toHaveLength(2);
  });
});

describe("scheduler", () => {
  it("runs due tasks, chains followers and schedules the next run", async () => {
    const { saveScheduledTask, runDueScheduledTasks, WAITING } =
      await import("../../src/server/automation/scheduler");
    const now = new Date();
    const first = await saveScheduledTask(prisma, {
      userId,
      projectId,
      task: {
        name: "Digest",
        frequency: "DAILY",
        firstRunAt: new Date(now.getTime() - 60_000).toISOString(),
        config: { kind: "DUE_DIGEST", days: 7 },
      },
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const follower = await saveScheduledTask(prisma, {
      userId,
      projectId,
      task: {
        name: "Board agent",
        frequency: "WEEKLY",
        firstRunAt: now.toISOString(),
        config: { kind: "AGENT_REVIEW", area: "PRODUCTION", maxProposals: 3 },
        afterTaskId: first.value.id,
      },
    });
    expect(follower.ok).toBe(true);
    if (!follower.ok) return;
    expect(
      (
        await prisma.scheduledTask.findUniqueOrThrow({
          where: { id: follower.value.id },
        })
      ).nextRunAt,
    ).toEqual(WAITING);

    expect(await runDueScheduledTasks(prisma, now)).toBe(1);
    const digest = await prisma.scheduledTask.findUniqueOrThrow({
      where: { id: first.value.id },
    });
    expect(digest.lastStatus).toBe("SUCCEEDED");
    expect(digest.lastResult).toMatch(/item\(s\) in the digest/);
    expect(digest.nextRunAt.getTime()).toBeGreaterThan(now.getTime());
    const chained = await prisma.scheduledTask.findUniqueOrThrow({
      where: { id: follower.value.id },
    });
    expect(chained.nextRunAt.getTime()).toBeLessThanOrEqual(Date.now());

    expect(await runDueScheduledTasks(prisma, new Date())).toBe(1);
    const after = await prisma.scheduledTask.findUniqueOrThrow({
      where: { id: follower.value.id },
    });
    expect(after.lastStatus).toBe("SUCCEEDED");
    expect(after.nextRunAt).toEqual(WAITING);
    expect(
      await prisma.notification.count({
        where: { projectId, kind: { in: ["task.due", "agent.production"] } },
      }),
    ).toBeGreaterThanOrEqual(1);
    // Nothing else is due: a second tick runs nothing.
    expect(await runDueScheduledTasks(prisma, new Date())).toBe(0);
  });

  it("queues one draft per topic, once per run", async () => {
    const { enqueueTopicBatch } =
      await import("../../src/server/automation/batch-service");
    const input = {
      projectId,
      type: "SOCIAL_POST" as const,
      platform: "LINKEDIN",
      topics: ["Spring walking routes", "Caring for leather shoes"],
      runKey: "test-run-1",
    };
    const first = await enqueueTopicBatch(prisma, input);
    expect(first.skipped).toBeNull();
    expect(first.jobIds).toHaveLength(2);
    const again = await enqueueTopicBatch(prisma, input);
    expect(again.jobIds).toEqual(first.jobIds);
    const job = await prisma.generationJob.findUniqueOrThrow({
      where: { id: first.jobIds[0]! },
    });
    expect(job.status).toBe("QUEUED");
    expect(job.request).toMatchObject({
      kind: "SOCIAL_ITEM_NEW",
      platform: "LINKEDIN",
      topic: "Spring walking routes",
    });
  });
});
