import "server-only";

import { createHash } from "node:crypto";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import {
  CopyGenerationRequestSchema,
  type GeneralCopyType,
} from "@/domain/copy/copy-schemas";
import {
  RepurposeRequestSchema,
  repurposeTopic,
  REPURPOSE_TARGETS,
} from "@/domain/repurpose/repurpose";
import type { Result } from "@/lib/result/result";
import { getNewJobGenerationConfiguration } from "@/server/ai/job-configuration";
import { createJobOnce } from "@/server/services/job-idempotency";

type RepurposeError = { code: "NOT_FOUND" | "VALIDATION"; message: string };

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);

const steps = (label: string) =>
  [
    ["prepare", "Preparing project context"],
    ["generate", label],
    ["validate", "Validating content"],
    ["save", "Saving content"],
  ].map(([key, text], ordinal) => ({ key: key!, label: text!, ordinal }));

export async function repurposeContent(
  prisma: PrismaClient,
  input: { userId: string; itemId: string; request: unknown },
): Promise<Result<{ jobIds: string[] }, RepurposeError>> {
  const request = RepurposeRequestSchema.safeParse(input.request);
  if (!request.success)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Choose what to create." },
    };
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
    include: {
      currentVersion: true,
      project: { include: { brief: true, modules: true } },
    },
  });
  const definition = item
    ? getContentTypeDefinition(item.module, item.type)
    : null;
  const parsed = definition?.snapshotSchema.safeParse(
    item?.currentVersion?.snapshot,
  );
  if (!item?.currentVersion || !definition || !parsed?.success)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This content no longer exists." },
    };
  const project = item.project;
  if (!project.currentBrandProfileVersionId)
    return {
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Generate the Brand Profile first.",
      },
    };
  const topic = repurposeTopic(
    item.title,
    definition.copyFormatter(parsed.data as never),
  );
  const source = {
    sourceItemId: item.id,
    sourceVersionId: item.currentVersion.id,
  };
  const target = request.data.target;
  const jobIds: string[] = [];

  if (target === "SOCIAL_POSTS" || target === "SOCIAL_CAROUSEL") {
    const contentType =
      target === "SOCIAL_POSTS" ? "SOCIAL_POST" : "SOCIAL_CAROUSEL";
    const platforms = request.data.platforms.length
      ? request.data.platforms
      : (["LINKEDIN", "INSTAGRAM"] as const);
    for (const [index, platform] of platforms.entries()) {
      const itemKey = `repurpose-${digest([item.currentVersion.id, contentType, platform])}`;
      const idempotencyKey = `repurpose:${itemKey}`;
      const job = await createJobOnce(
        prisma,
        { projectId: project.id, idempotencyKey },
        () =>
          prisma.generationJob.upsert({
            where: {
              projectId_idempotencyKey: {
                projectId: project.id,
                idempotencyKey,
              },
            },
            update: {},
            create: {
              ...getNewJobGenerationConfiguration({
                promptKey: `social.${contentType.toLocaleLowerCase()}.generation`,
                ...(project.brief
                  ? { briefRevision: project.brief.revision }
                  : {}),
                purpose: "ITEM_GENERATION",
              }),
              projectId: project.id,
              scopeType: "CONTENT_ITEM",
              scopeId: itemKey,
              module: "SOCIAL",
              status: "QUEUED",
              idempotencyKey,
              request: {
                kind: "SOCIAL_ITEM_NEW",
                itemKey,
                contentType,
                platform,
                objective: "EDUCATION",
                ordinal: index + 1,
                brandProfileVersionId: project.currentBrandProfileVersionId,
                topic,
                includeHashtags: true,
                scenario: "success",
                ...source,
              } as Prisma.InputJsonValue,
              steps: { create: steps("Creating Social item") },
            },
          }),
      );
      jobIds.push(job.id);
    }
  } else {
    const contentType = target as GeneralCopyType;
    const stored = project.modules.find((m) => m.module === "COPY");
    const base = stored
      ? CopyGenerationRequestSchema.safeParse(stored.settings)
      : null;
    const settings = CopyGenerationRequestSchema.parse({
      ...(base?.success ? base.data : {}),
      schemaVersion: "1.0",
      copyTypes: [contentType],
      quantity: 1,
      purpose: base?.success ? base.data.purpose : "INFORM",
      topic,
      audience: base?.success
        ? base.data.audience
        : { summary: "The audience defined in the Brand Profile." },
      toneOverride: base?.success ? base.data.toneOverride : "BRAND_DEFAULT",
      lengthPreference: base?.success
        ? base.data.lengthPreference
        : { value: "MEDIUM" },
      outputLanguage: project.outputLanguage,
      notes: `Keep the facts of the source piece "${item.title.slice(0, 120)}". Do not add new claims.`,
      mockScenario: "success",
    });
    const itemKey = `repurpose-${digest([item.currentVersion.id, contentType])}`;
    const idempotencyKey = `repurpose:${itemKey}`;
    const job = await createJobOnce(
      prisma,
      { projectId: project.id, idempotencyKey },
      () =>
        prisma.generationJob.upsert({
          where: {
            projectId_idempotencyKey: {
              projectId: project.id,
              idempotencyKey,
            },
          },
          update: {},
          create: {
            ...getNewJobGenerationConfiguration({
              promptKey: `copy.${contentType.toLocaleLowerCase()}.generation`,
              ...(project.brief
                ? { briefRevision: project.brief.revision }
                : {}),
              purpose: "ITEM_GENERATION",
            }),
            projectId: project.id,
            scopeType: "CONTENT_ITEM",
            scopeId: itemKey,
            module: "COPY",
            status: "QUEUED",
            idempotencyKey,
            request: {
              kind: "COPY_ITEM_NEW",
              itemKey,
              contentType,
              ordinal: 1,
              settings,
              brandProfileVersionId: project.currentBrandProfileVersionId,
              scenario: "success",
              ...source,
            } as Prisma.InputJsonValue,
            steps: { create: steps("Writing structured copy") },
          },
        }),
    );
    jobIds.push(job.id);
  }
  await prisma.activityEvent.create({
    data: {
      projectId: project.id,
      actorUserId: input.userId,
      kind: "content.repurposed",
      subjectType: "ContentItem",
      subjectId: item.id,
      summary: `Repurposed into ${REPURPOSE_TARGETS[target].label.toLocaleLowerCase()}: ${item.title}`,
      metadata: { target, jobIds },
    },
  });
  return { ok: true, value: { jobIds } };
}
