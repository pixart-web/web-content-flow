import "server-only";

import { createHash } from "node:crypto";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { BATCH_TYPES, type BatchType } from "@/domain/automation/automation";
import { CopyGenerationRequestSchema } from "@/domain/copy/copy-schemas";
import { getNewJobGenerationConfiguration } from "@/server/ai/job-configuration";
import { createJobOnce } from "@/server/services/job-idempotency";

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);

const steps = (label: string) =>
  [
    ["prepare", "Preparing project context"],
    ["generate", label],
    ["validate", "Validating content"],
    ["save", "Saving content"],
  ].map(([key, text], ordinal) => ({ key: key!, label: text!, ordinal }));

/** Queues one generation job per topic. New items land in the board as
 * drafts for approval, like any other generation. `runKey` makes a batch
 * idempotent: running the same batch run twice queues nothing new. */
export async function enqueueTopicBatch(
  prisma: PrismaClient,
  input: {
    projectId: string;
    type: BatchType;
    platform?: string | undefined;
    topics: string[];
    runKey: string;
  },
): Promise<{ jobIds: string[]; skipped: string | null }> {
  const project = await prisma.project.findUnique({
    where: { id: input.projectId },
    include: { brief: true, modules: true },
  });
  if (!project?.currentBrandProfileVersionId)
    return { jobIds: [], skipped: "Generate the Brand Profile first." };
  const contentModule = BATCH_TYPES[input.type].module;
  const jobIds: string[] = [];
  for (const [index, topic] of input.topics.entries()) {
    const itemKey = `batch-${digest([input.runKey, input.type, input.platform, topic])}`;
    const common = {
      projectId: project.id,
      scopeType: "CONTENT_ITEM",
      scopeId: itemKey,
      module: contentModule,
      status: "QUEUED",
      idempotencyKey: `batch:${itemKey}`,
    } as const;
    let request: Prisma.InputJsonValue;
    let promptKey: string;
    let label: string;
    if (contentModule === "SOCIAL") {
      promptKey = "social.social_post.generation";
      label = "Creating Social item";
      request = {
        kind: "SOCIAL_ITEM_NEW",
        itemKey,
        contentType: "SOCIAL_POST",
        platform: input.platform ?? "LINKEDIN",
        objective: "EDUCATION",
        ordinal: index + 1,
        brandProfileVersionId: project.currentBrandProfileVersionId,
        topic,
        includeHashtags: true,
        scenario: "success",
      };
    } else {
      const stored = project.modules.find((m) => m.module === "COPY");
      const base = stored
        ? CopyGenerationRequestSchema.safeParse(stored.settings)
        : null;
      const settings = CopyGenerationRequestSchema.parse({
        ...(base?.success ? base.data : {}),
        schemaVersion: "1.0",
        copyTypes: [input.type],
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
        mockScenario: "success",
      });
      promptKey = `copy.${input.type.toLocaleLowerCase()}.generation`;
      label = "Writing structured copy";
      request = {
        kind: "COPY_ITEM_NEW",
        itemKey,
        contentType: input.type,
        ordinal: index + 1,
        settings,
        brandProfileVersionId: project.currentBrandProfileVersionId,
        scenario: "success",
      } as Prisma.InputJsonValue;
    }
    const job = await createJobOnce(
      prisma,
      { projectId: project.id, idempotencyKey: common.idempotencyKey },
      () =>
        prisma.generationJob.upsert({
          where: {
            projectId_idempotencyKey: {
              projectId: project.id,
              idempotencyKey: common.idempotencyKey,
            },
          },
          update: {},
          create: {
            ...getNewJobGenerationConfiguration({
              promptKey,
              ...(project.brief
                ? { briefRevision: project.brief.revision }
                : {}),
              purpose: "ITEM_GENERATION",
            }),
            ...common,
            request,
            steps: { create: steps(label) },
          },
        }),
    );
    jobIds.push(job.id);
  }
  return { jobIds, skipped: null };
}
