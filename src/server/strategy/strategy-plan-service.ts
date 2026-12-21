import "server-only";

import { randomUUID } from "node:crypto";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  draftStrategyPlan,
  type StrategyObjective,
  type StrategyPlanSnapshot,
  StrategyPlanSnapshotSchema,
} from "@/domain/strategy/strategy-plan";
import type { Result } from "@/lib/result/result";

// Fase 07: strategy plans are content items (module COPY, type
// STRATEGY_PLAN), so they use the same versions, board and approval
// workflow as everything else. They are written by the owner from a
// template; no model is involved.

type StrategyError = {
  code: "NOT_FOUND" | "NO_BRAND_PROFILE" | "VALIDATION" | "CONFLICT";
  message: string;
};

function provenance(brandProfileVersionId: string) {
  return {
    provider: "mock",
    model: "strategy-template",
    promptVersion: "none",
    schemaVersion: "1.0",
    requestId: randomUUID(),
    generationJobId: null,
    brandProfileVersionId,
    generatedAt: new Date().toISOString(),
    mock: false,
  } satisfies Prisma.InputJsonValue;
}

export async function createStrategyPlan(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; objective: StrategyObjective },
): Promise<Result<{ itemId: string }, StrategyError>> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: {
      id: true,
      brandName: true,
      currentBrandProfileVersion: { select: { id: true, snapshot: true } },
    },
  });
  if (!project)
    return { ok: false, error: { code: "NOT_FOUND", message: "Not found." } };
  const brand = project.currentBrandProfileVersion;
  if (!brand)
    return {
      ok: false,
      error: {
        code: "NO_BRAND_PROFILE",
        message: "Create the Brand Profile first.",
      },
    };
  const audienceSummary = (
    brand.snapshot as { targetAudienceSummary?: unknown }
  )?.targetAudienceSummary;
  const snapshot = draftStrategyPlan({
    objective: input.objective,
    brandName: project.brandName,
    audienceSummary:
      typeof audienceSummary === "string" ? audienceSummary : null,
  });
  const itemId = await prisma.$transaction(async (tx) => {
    const item = await tx.contentItem.create({
      data: {
        projectId: project.id,
        module: "COPY",
        type: "STRATEGY_PLAN",
        title: snapshot.title,
        sourceBrandProfileVersionId: brand.id,
      },
    });
    const version = await tx.contentItemVersion.create({
      data: {
        contentItemId: item.id,
        versionNumber: 1,
        schemaVersion: "1.0",
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        source: "MANUAL_EDIT",
        actorUserId: input.userId,
        brandProfileVersionId: brand.id,
        mock: false,
        provenance: provenance(brand.id),
      },
    });
    await tx.contentItem.update({
      where: { id: item.id },
      data: { currentVersionId: version.id },
    });
    await tx.activityEvent.create({
      data: {
        projectId: project.id,
        actorUserId: input.userId,
        kind: "content.created",
        subjectType: "CONTENT_ITEM",
        subjectId: item.id,
        summary: `Strategy plan created: ${snapshot.title}`,
      },
    });
    return item.id;
  });
  return { ok: true, value: { itemId } };
}

export async function getStrategyPlan(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; itemId: string },
) {
  const item = await prisma.contentItem.findFirst({
    where: {
      id: input.itemId,
      projectId: input.projectId,
      type: "STRATEGY_PLAN",
      project: { userId: input.userId },
    },
    include: { currentVersion: true },
  });
  if (!item?.currentVersion) return null;
  const plan = StrategyPlanSnapshotSchema.safeParse(
    item.currentVersion.snapshot,
  );
  if (!plan.success) return null;
  return { item, plan: plan.data };
}

export async function listStrategyPlans(
  prisma: PrismaClient,
  input: { userId: string; projectId: string },
) {
  return prisma.contentItem.findMany({
    where: {
      projectId: input.projectId,
      type: "STRATEGY_PLAN",
      project: { userId: input.userId },
    },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      updatedAt: true,
      currentVersion: { select: { snapshot: true } },
    },
  });
}

export async function saveStrategyPlan(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    itemId: string;
    expectedCurrentVersionId: string;
    snapshot: unknown;
  },
): Promise<Result<{ versionNumber: number }, StrategyError>> {
  const current = await getStrategyPlan(prisma, input);
  if (!current)
    return { ok: false, error: { code: "NOT_FOUND", message: "Not found." } };
  const parsed = StrategyPlanSnapshotSchema.safeParse(input.snapshot);
  if (!parsed.success)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Check the plan fields." },
    };
  const plan: StrategyPlanSnapshot = parsed.data;
  const brandId = current.item.currentVersion!.brandProfileVersionId;
  const saved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.contentItem.updateMany({
      where: {
        id: current.item.id,
        currentVersionId: input.expectedCurrentVersionId,
      },
      data: { title: plan.title },
    });
    if (count === 0) return null;
    const last = await tx.contentItemVersion.aggregate({
      where: { contentItemId: current.item.id },
      _max: { versionNumber: true },
    });
    const versionNumber = (last._max.versionNumber ?? 0) + 1;
    const version = await tx.contentItemVersion.create({
      data: {
        contentItemId: current.item.id,
        versionNumber,
        schemaVersion: "1.0",
        snapshot: plan as unknown as Prisma.InputJsonValue,
        source: "MANUAL_EDIT",
        actorUserId: input.userId,
        brandProfileVersionId: brandId,
        mock: false,
        provenance: provenance(brandId),
      },
    });
    await tx.contentItem.update({
      where: { id: current.item.id },
      data: { currentVersionId: version.id },
    });
    return versionNumber;
  });
  if (saved === null)
    return {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "This plan changed in the meantime. Refresh.",
      },
    };
  return { ok: true, value: { versionNumber: saved } };
}
