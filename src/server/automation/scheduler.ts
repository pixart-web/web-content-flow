import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  nextRunAfter,
  ScheduledTaskInputSchema,
  TaskConfigSchema,
  type TaskConfig,
  type TaskFrequency,
} from "@/domain/automation/automation";
import type { Result } from "@/lib/result/result";
import { notify } from "@/server/notifications/notification-service";

import { runAgent } from "./agents";
import { enqueueTopicBatch } from "./batch-service";

// The worker's scheduler: runs due ScheduledTasks. A task is claimed with a
// compare-and-set on nextRunAt, so two workers never run it twice.

// Chained tasks wait here until the task before them finishes.
export const WAITING = new Date("9999-12-31T00:00:00Z");

type StoredConfig = { task: TaskConfig; afterTaskId?: string };

export function readTaskConfig(value: unknown): StoredConfig | null {
  const raw = value as { task?: unknown; afterTaskId?: unknown } | null;
  const task = TaskConfigSchema.safeParse(raw?.task);
  if (!task.success) return null;
  return {
    task: task.data,
    ...(typeof raw?.afterTaskId === "string"
      ? { afterTaskId: raw.afterTaskId }
      : {}),
  };
}

export async function saveScheduledTask(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; task: unknown },
): Promise<Result<{ id: string }, { code: string; message: string }>> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "Project not found." },
    };
  const parsed = ScheduledTaskInputSchema.safeParse(input.task);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check the task.",
      },
    };
  if (parsed.data.afterTaskId) {
    const before = await prisma.scheduledTask.findFirst({
      where: { id: parsed.data.afterTaskId, projectId: project.id },
      select: { id: true },
    });
    if (!before)
      return {
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Choose a task of this project.",
        },
      };
  }
  const config: StoredConfig = {
    task: parsed.data.config,
    ...(parsed.data.afterTaskId
      ? { afterTaskId: parsed.data.afterTaskId }
      : {}),
  };
  const task = await prisma.scheduledTask.create({
    data: {
      projectId: project.id,
      kind: parsed.data.config.kind,
      name: parsed.data.name,
      frequency: parsed.data.frequency,
      config: config as unknown as Prisma.InputJsonValue,
      nextRunAt: parsed.data.afterTaskId ? WAITING : parsed.data.firstRunAt,
    },
  });
  return { ok: true, value: { id: task.id } };
}

async function execute(
  prisma: PrismaClient,
  task: { id: string; projectId: string; nextRunAt: Date },
  userId: string,
  config: TaskConfig,
): Promise<{ ok: boolean; message: string }> {
  const base = `/app/projects/${task.projectId}`;
  switch (config.kind) {
    case "DUE_DIGEST": {
      const until = new Date(Date.now() + config.days * 86_400_000);
      const items = await prisma.contentItem.findMany({
        where: {
          projectId: task.projectId,
          dueDate: { lte: until },
          status: { not: "PUBLISHED" },
        },
        orderBy: { dueDate: "asc" },
        select: { title: true, dueDate: true },
        take: 30,
      });
      if (!items.length) return { ok: true, message: "Nothing due." };
      await notify(prisma, {
        userId,
        projectId: task.projectId,
        kind: "task.due",
        title: `${items.length} item(s) due within ${config.days} day(s)`,
        body: items
          .map(
            (item) =>
              `${item.dueDate!.toISOString().slice(0, 10)} · ${item.title}`,
          )
          .join("\n"),
        href: `${base}/board`,
      });
      return { ok: true, message: `${items.length} item(s) in the digest.` };
    }
    case "WORDPRESS_SYNC": {
      const { syncPublications } =
        await import("@/server/wordpress/wordpress-publish-service");
      const result = await syncPublications(prisma, {
        userId,
        projectId: task.projectId,
      });
      return result.ok
        ? {
            ok: true,
            message: `Checked ${result.value.checked}, changed ${result.value.changed}.`,
          }
        : { ok: false, message: result.error.message };
    }
    case "CONTENT_BATCH": {
      const batch = await enqueueTopicBatch(prisma, {
        projectId: task.projectId,
        type: config.type,
        platform: config.platform,
        topics: config.topics,
        runKey: `${task.id}:${task.nextRunAt.toISOString()}`,
      });
      return batch.skipped
        ? { ok: false, message: batch.skipped }
        : { ok: true, message: `Queued ${batch.jobIds.length} item(s).` };
    }
    case "AGENT_REVIEW":
      return runAgent(prisma, {
        projectId: task.projectId,
        userId,
        area: config.area,
        maxProposals: config.maxProposals,
        runKey: `${task.id}:${task.nextRunAt.toISOString()}`,
      });
  }
}

/** Runs one task now (claimed by the caller) and chains its followers. */
async function runClaimed(
  prisma: PrismaClient,
  task: {
    id: string;
    projectId: string;
    name: string;
    nextRunAt: Date;
    config: unknown;
    project: { userId: string };
  },
) {
  const stored = readTaskConfig(task.config);
  const result = stored
    ? await execute(prisma, task, task.project.userId, stored.task).catch(
        () => ({
          ok: false,
          message: "The task failed unexpectedly.",
        }),
      )
    : { ok: false, message: "The task settings cannot be read." };
  await prisma.scheduledTask.update({
    where: { id: task.id },
    data: {
      lastStatus: result.ok ? "SUCCEEDED" : "FAILED",
      lastResult: result.message.slice(0, 500),
    },
  });
  await prisma.activityEvent.create({
    data: {
      projectId: task.projectId,
      actorUserId: task.project.userId,
      kind: "automation.task",
      subjectType: "ScheduledTask",
      subjectId: task.id,
      summary:
        `${task.name}: ${result.ok ? "done" : "failed"} — ${result.message}`.slice(
          0,
          500,
        ),
      metadata: { ok: result.ok },
    },
  });
  if (!result.ok)
    await notify(prisma, {
      userId: task.project.userId,
      projectId: task.projectId,
      kind: "automation.failed",
      title: `Task "${task.name}" failed`,
      body: result.message,
      href: `/app/projects/${task.projectId}/workflow`,
    });
  else {
    // Chaining: tasks set to run after this one start now.
    const followers = await prisma.scheduledTask.findMany({
      where: { projectId: task.projectId, enabled: true, nextRunAt: WAITING },
      select: { id: true, config: true },
    });
    const ready = followers
      .filter(
        (follower) => readTaskConfig(follower.config)?.afterTaskId === task.id,
      )
      .map((follower) => follower.id);
    if (ready.length)
      await prisma.scheduledTask.updateMany({
        where: { id: { in: ready }, nextRunAt: WAITING },
        data: { nextRunAt: new Date() },
      });
  }
  return result;
}

/** Claims and runs every due task. Returns how many ran. */
export async function runDueScheduledTasks(
  prisma: PrismaClient,
  now = new Date(),
  limit = 5,
) {
  const due = await prisma.scheduledTask.findMany({
    where: { enabled: true, nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take: limit,
    include: { project: { select: { userId: true } } },
  });
  let ran = 0;
  for (const task of due) {
    const stored = readTaskConfig(task.config);
    const next = stored?.afterTaskId
      ? WAITING
      : nextRunAfter(task.frequency as TaskFrequency, task.nextRunAt, now);
    const claimed = await prisma.scheduledTask.updateMany({
      where: { id: task.id, enabled: true, nextRunAt: task.nextRunAt },
      data: {
        lastRunAt: now,
        lastStatus: "RUNNING",
        ...(next ? { nextRunAt: next } : { enabled: false }),
      },
    });
    if (claimed.count !== 1) continue;
    await runClaimed(prisma, task);
    ran += 1;
  }
  return ran;
}

/** "Run now" from the UI: due immediately, picked up by the worker. */
export async function runTaskNow(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
) {
  const result = await prisma.scheduledTask.updateMany({
    where: { id: taskId, project: { userId } },
    data: { nextRunAt: new Date(), enabled: true },
  });
  return result.count === 1;
}

export async function setTaskEnabled(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
  enabled: boolean,
) {
  const result = await prisma.scheduledTask.updateMany({
    where: { id: taskId, project: { userId } },
    data: { enabled },
  });
  return result.count === 1;
}

export async function deleteTask(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
) {
  const result = await prisma.scheduledTask.deleteMany({
    where: { id: taskId, project: { userId } },
  });
  return result.count === 1;
}
