import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import {
  isTransformable,
  TransformationRequestSchema,
  transformPromptKey,
  type TransformationRequest,
} from "@/domain/transformations/transformations";
import type { Result } from "@/lib/result/result";
import { getNewJobGenerationConfiguration } from "@/server/ai/job-configuration";
import { getPrisma } from "@/server/db/prisma";
import { createJobOnce } from "@/server/services/job-idempotency";

type TransformationError = {
  code: "NOT_FOUND" | "VALIDATION" | "CONFLICT";
  message: string;
};

const steps = [
  ["prepare", "Reading the current version"],
  ["generate", "Transforming the content"],
  ["validate", "Checking the structure"],
  ["save", "Saving a new version"],
] as const;

export async function queueContentTransformation(input: {
  userId: string;
  itemId: string;
  expectedCurrentVersionId: string;
  transformation: unknown;
}): Promise<Result<{ jobId: string; projectId: string }, TransformationError>> {
  const parsed = TransformationRequestSchema.safeParse(input.transformation);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check the transformation.",
      },
    };
  const prisma = getPrisma();
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
    include: { project: true, currentVersion: true },
  });
  if (!item?.currentVersion)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This content no longer exists." },
    };
  if (
    !isTransformable(item.module, item.type) ||
    !getContentTypeDefinition(item.module, item.type)
  )
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "This content type cannot be transformed.",
      },
    };
  if (
    item.currentVersionId !== input.expectedCurrentVersionId ||
    !item.project.currentBrandProfileVersionId
  )
    return {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Reload the latest version before transforming it.",
      },
    };
  const active = await prisma.generationJob.findFirst({
    where: {
      projectId: item.projectId,
      scopeType: "CONTENT_ITEM",
      scopeId: item.id,
      status: {
        in: ["PREPARING", "QUEUED", "RUNNING", "VALIDATING", "SAVING"],
      },
    },
    select: { id: true },
  });
  if (active)
    return {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Wait for the current generation on this item to finish.",
      },
    };
  const transformation: TransformationRequest = parsed.data;
  const idempotencyKey = `CONTENT_TRANSFORM:${item.id}:${item.currentVersionId}:${JSON.stringify(transformation)}`;
  const promptKey = transformPromptKey(
    item.module,
    item.type,
    item.currentVersion.snapshot,
  );
  const job = await createJobOnce(
    prisma,
    { projectId: item.projectId, idempotencyKey },
    () =>
      prisma.generationJob.upsert({
        where: {
          projectId_idempotencyKey: {
            projectId: item.projectId,
            idempotencyKey,
          },
        },
        update: {},
        create: {
          ...getNewJobGenerationConfiguration({
            promptKey,
            purpose: "WHOLE_ITEM_REGENERATION",
          }),
          projectId: item.projectId,
          scopeType: "CONTENT_ITEM",
          scopeId: item.id,
          module: item.module,
          status: "QUEUED",
          idempotencyKey,
          request: {
            kind: "CONTENT_TRANSFORM",
            itemId: item.id,
            expectedCurrentVersionId: item.currentVersionId,
            brandProfileVersionId: item.project.currentBrandProfileVersionId,
            actorUserId: input.userId,
            transformation,
          } as Prisma.InputJsonValue,
          steps: {
            create: steps.map(([key, label], index) => ({
              key,
              label,
              ordinal: index,
            })),
          },
        },
      }),
  );
  return { ok: true, value: { jobId: job.id, projectId: item.projectId } };
}

/** The latest transformation of an item, for its progress panel. */
export async function latestTransformation(userId: string, itemId: string) {
  const job = await getPrisma().generationJob.findFirst({
    where: {
      scopeType: "CONTENT_ITEM",
      scopeId: itemId,
      project: { userId },
      request: { path: ["kind"], equals: "CONTENT_TRANSFORM" },
    },
    orderBy: { createdAt: "desc" },
    include: { steps: { orderBy: { ordinal: "asc" } } },
  });
  if (!job) return null;
  const transformation = TransformationRequestSchema.safeParse(
    (job.request as { transformation?: unknown }).transformation,
  );
  return {
    id: job.id,
    status: job.status,
    mode: job.mode,
    safeErrorCode: job.safeErrorCode,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
    transformation: transformation.success ? transformation.data : null,
    steps: job.steps.map((s) => ({
      key: s.key,
      label: s.label,
      status: s.status,
    })),
  };
}
