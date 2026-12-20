import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  onTrigger,
  type PublicationLedger,
  type ScheduledPublication,
  scheduleCampaign,
} from "@/domain/autopilot/autopilot";

import { listRuns, recordRun, studioKind } from "./studio-runs";

// Fase 37 on a page. The ledger lives in the database: a claim is taken
// under a PostgreSQL advisory lock on the key, so two triggers at the same
// moment (two tabs, a retried event) publish once. Publishing here is
// simulated: it records what would be sent to each channel.

type Owner = { userId: string; projectId: string };
export type ScheduleRun = {
  campaignId: string;
  title: string;
  publications: ScheduledPublication[];
};

const CLAIM = "autopilot-claim";
const DONE = "autopilot-published";

function prismaLedger(prisma: PrismaClient, owner: Owner): PublicationLedger {
  return {
    async claim(key) {
      return prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`autopilot:${owner.projectId}:${key}`}))`;
        const existing = await tx.activityEvent.findFirst({
          where: {
            projectId: owner.projectId,
            kind: studioKind(CLAIM),
            subjectId: key,
          },
        });
        if (existing) return false;
        await tx.activityEvent.create({
          data: {
            projectId: owner.projectId,
            actorUserId: owner.userId,
            kind: studioKind(CLAIM),
            subjectType: "Publication",
            subjectId: key,
            summary: `Claimed ${key}`,
            metadata: { key },
          },
        });
        return true;
      });
    },
    async complete(key, result) {
      await prisma.activityEvent.create({
        data: {
          projectId: owner.projectId,
          actorUserId: owner.userId,
          kind: studioKind(DONE),
          subjectType: "Publication",
          subjectId: key,
          summary: `Published (simulated) ${key}`,
          metadata: { key, remoteId: result.remoteId },
        },
      });
    },
    async release(key) {
      await prisma.activityEvent.deleteMany({
        where: {
          projectId: owner.projectId,
          kind: studioKind(CLAIM),
          subjectId: key,
        },
      });
    },
  };
}

export async function approvedItems(prisma: PrismaClient, owner: Owner) {
  return prisma.contentItem.findMany({
    where: {
      projectId: owner.projectId,
      project: { userId: owner.userId },
      status: "APPROVED",
    },
    select: { id: true, title: true, module: true, type: true, status: true },
    orderBy: { updatedAt: "desc" },
    take: 40,
  });
}

export async function createSchedule(
  prisma: PrismaClient,
  owner: Owner,
  input: {
    title: string;
    itemIds: string[];
    startAt: Date;
    everyHours: number;
  },
) {
  const items = await prisma.contentItem.findMany({
    where: {
      id: { in: input.itemIds },
      projectId: owner.projectId,
      project: { userId: owner.userId },
    },
    select: { id: true, title: true, module: true, status: true },
  });
  const campaignId = `c${Date.now().toString(36)}`;
  const result = scheduleCampaign(
    {
      id: campaignId,
      status:
        items.length && items.every((i) => i.status === "APPROVED")
          ? "APPROVED"
          : "IN_REVIEW",
      items: items.map((i) => ({
        id: i.id,
        status: i.status,
        channel: i.module.toLowerCase(),
        title: i.title,
      })),
    },
    input.itemIds.map((itemId, index) => ({
      itemId,
      at: new Date(
        input.startAt.getTime() + index * input.everyHours * 3_600_000,
      ).toISOString(),
    })),
  );
  if (!result.ok) return result;
  await recordRun(prisma, {
    ...owner,
    tool: "autopilot",
    summary: `Schedule: ${input.title}`,
    metadata: {
      campaignId,
      title: input.title,
      publications: result.publications,
    } satisfies ScheduleRun,
  });
  return { ok: true as const };
}

export async function trigger(
  prisma: PrismaClient,
  owner: Owner,
  at: Date,
  copies = 1,
) {
  const schedules = await listRuns<ScheduleRun>(prisma, {
    ...owner,
    tool: "autopilot",
    take: 20,
  });
  const publications = schedules.flatMap((s) => s.metadata.publications);
  const ledger = prismaLedger(prisma, owner);
  let counter = 0;
  const publish = async (p: ScheduledPublication) => ({
    remoteId: `sim-${p.channel}-${Date.now().toString(36)}-${(counter += 1)}`,
  });
  const results = await Promise.all(
    Array.from({ length: copies }, () =>
      onTrigger({ at: at.toISOString() }, publications, ledger, publish),
    ),
  );
  await recordRun(prisma, {
    ...owner,
    tool: "autopilot-trigger",
    summary: `Trigger ×${copies} at ${at.toISOString()}`,
    metadata: {
      at: at.toISOString(),
      copies,
      sent: results.flatMap((r) => r.sent),
    },
  });
  return { sent: results.flatMap((r) => r.sent).length };
}

export async function scheduleState(prisma: PrismaClient, owner: Owner) {
  const [schedules, done, triggers] = await Promise.all([
    listRuns<ScheduleRun>(prisma, { ...owner, tool: "autopilot", take: 20 }),
    prisma.activityEvent.findMany({
      where: {
        projectId: owner.projectId,
        project: { userId: owner.userId },
        kind: studioKind(DONE),
      },
      select: { subjectId: true, createdAt: true, metadata: true },
    }),
    listRuns<{ copies: number; sent: string[] }>(prisma, {
      ...owner,
      tool: "autopilot-trigger",
      take: 10,
    }),
  ]);
  const published = new Map<
    string,
    { at: Date; count: number; remoteId: string }
  >();
  for (const row of done) {
    const entry = published.get(row.subjectId ?? "");
    published.set(row.subjectId ?? "", {
      at: entry?.at ?? row.createdAt,
      count: (entry?.count ?? 0) + 1,
      remoteId: String((row.metadata as { remoteId?: string })?.remoteId ?? ""),
    });
  }
  return { schedules, published, triggers };
}
