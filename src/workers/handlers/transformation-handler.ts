import type { z } from "zod";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { CURRENT_PROMPT_VERSION } from "@/ai/prompts/registry";
import { BrandProfileSchema } from "@/domain/brand-profile/brand-profile-schema";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import {
  isTransformable,
  transformationInstructions,
  TransformationRequestSchema,
  transformationSummary,
  transformPromptKey,
} from "@/domain/transformations/transformations";
import { ProviderError } from "@/server/ai/ai-provider";
import { generateProductionSnapshot } from "@/server/ai/generation-executor";
import { createContentVersion } from "@/server/services/content-version-service";

type Job = {
  id: string;
  projectId: string;
  request: unknown;
  leaseToken: string | null;
};

type TransformJobRequest = {
  kind: "CONTENT_TRANSFORM";
  itemId: string;
  expectedCurrentVersionId: string;
  brandProfileVersionId: string;
  actorUserId?: string;
  transformation: unknown;
};

async function step(
  prisma: PrismaClient,
  jobId: string,
  key: string,
  status: "RUNNING" | "COMPLETED",
) {
  const now = new Date();
  await prisma.generationJobStep.updateMany({
    where: { jobId, key },
    data: {
      status,
      ...(status === "RUNNING" ? { startedAt: now } : { completedAt: now }),
    },
  });
}

/** Rewrites one item with a transformation and saves a new REGENERATED
 * version. On any failure the current version stays untouched. */
export async function handleContentTransformJob(
  prisma: PrismaClient,
  job: Job,
) {
  const request = job.request as TransformJobRequest;
  try {
    await step(prisma, job.id, "prepare", "RUNNING");
    const transformation = TransformationRequestSchema.safeParse(
      request.transformation,
    );
    if (!transformation.success) throw new Error("INVALID_REQUEST");
    const item = await prisma.contentItem.findFirst({
      where: { id: request.itemId, projectId: job.projectId },
      include: { currentVersion: true },
    });
    if (!item?.currentVersion) throw new Error("ITEM_NOT_FOUND");
    if (item.currentVersionId !== request.expectedCurrentVersionId)
      throw new Error("CONFLICT");
    if (!isTransformable(item.module, item.type))
      throw new Error("INVALID_REQUEST");
    const definition = getContentTypeDefinition(item.module, item.type);
    if (!definition) throw new Error("INVALID_REQUEST");
    const current = definition.snapshotSchema.safeParse(
      item.currentVersion.snapshot,
    );
    if (!current.success) throw new Error("INVALID_REQUEST");
    const currentSnapshot = current.data as Record<string, unknown>;
    const profileRow = await prisma.brandProfileVersion.findFirst({
      where: {
        id: request.brandProfileVersionId,
        brandProfile: { projectId: job.projectId },
      },
    });
    if (!profileRow) throw new Error("PROFILE_NOT_FOUND");
    const brand = BrandProfileSchema.parse(profileRow.snapshot);
    await step(prisma, job.id, "prepare", "COMPLETED");

    await step(prisma, job.id, "generate", "RUNNING");
    const previousProvenance =
      typeof currentSnapshot.provenance === "object" &&
      currentSnapshot.provenance !== null
        ? (currentSnapshot.provenance as Record<string, unknown>)
        : {};
    // Mock mode keeps the text: a deterministic stand-in cannot translate or
    // shorten. The new version still records the run and stays restorable.
    const candidate = {
      ...currentSnapshot,
      provenance: {
        ...previousProvenance,
        requestId: job.id,
        generationJobId: job.id,
        brandProfileVersionId: request.brandProfileVersionId,
        generatedAt: new Date().toISOString(),
      },
    };
    const generated = await generateProductionSnapshot(prisma, {
      jobId: job.id,
      candidate,
      schema: definition.snapshotSchema as unknown as z.ZodType<
        Record<string, unknown>
      >,
      context: {
        transformation: {
          kind: transformation.data.kind,
          instructions: transformationInstructions(transformation.data),
        },
        brandProfile: brand,
        currentSnapshot,
      },
      promptKey: transformPromptKey(item.module, item.type, currentSnapshot),
      promptVersion: CURRENT_PROMPT_VERSION,
      purpose: "WHOLE_ITEM_REGENERATION",
    });
    await step(prisma, job.id, "generate", "COMPLETED");

    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: "VALIDATING" },
    });
    await step(prisma, job.id, "validate", "RUNNING");
    const output = generated.snapshot as Record<string, unknown>;
    // The content type is identity, not prose: a transformation never
    // changes what kind of item this is.
    if (
      "contentType" in currentSnapshot &&
      output.contentType !== currentSnapshot.contentType
    )
      throw new Error("INVALID_OUTPUT");
    if (
      "pageType" in currentSnapshot &&
      output.pageType !== currentSnapshot.pageType
    )
      throw new Error("INVALID_OUTPUT");
    await step(prisma, job.id, "validate", "COMPLETED");

    await prisma.generationJob.update({
      where: { id: job.id },
      data: { status: "SAVING" },
    });
    await step(prisma, job.id, "save", "RUNNING");
    const existing = await prisma.contentItemVersion.findUnique({
      where: { sourceJobId: job.id },
    });
    if (!existing) {
      const provenance = output.provenance as { mock?: boolean } | undefined;
      const result = await createContentVersion(prisma, {
        itemId: item.id,
        expectedCurrentVersionId: request.expectedCurrentVersionId,
        snapshot: output,
        source: "REGENERATED",
        brandProfileVersionId: request.brandProfileVersionId,
        provenance: output.provenance,
        sourceJobId: job.id,
        mock: provenance?.mock ?? true,
      });
      if (!result.ok)
        throw new Error(
          result.error.code === "CONFLICT" ? "CONFLICT" : "INVALID_OUTPUT",
        );
      await prisma.activityEvent.create({
        data: {
          projectId: job.projectId,
          actorUserId: request.actorUserId ?? null,
          kind: "content.transformed",
          subjectType: "ContentItem",
          subjectId: item.id,
          summary: `${transformationSummary(transformation.data)}: ${item.title}`,
          metadata: {
            transformation: transformation.data,
            versionNumber: result.value.versionNumber,
            jobId: job.id,
            mock: provenance?.mock ?? true,
          } as Prisma.InputJsonValue,
        },
      });
    }
    await step(prisma, job.id, "save", "COMPLETED");
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
        safeErrorCode: null,
        safeErrorDetails: {},
      },
    });
  } catch (error: unknown) {
    const code =
      error instanceof ProviderError
        ? error.code
        : error instanceof Error &&
            [
              "CONFLICT",
              "ITEM_NOT_FOUND",
              "PROFILE_NOT_FOUND",
              "INVALID_REQUEST",
            ].includes(error.message)
          ? error.message
          : "INVALID_OUTPUT";
    await prisma.generationJobStep.updateMany({
      where: { jobId: job.id, status: "RUNNING" },
      data: { status: "FAILED", completedAt: new Date(), safeErrorCode: code },
    });
    await prisma.generationJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        completedAt: new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
        safeErrorCode: code,
        safeErrorDetails: { currentContentUnchanged: true },
      },
    });
  }
}
