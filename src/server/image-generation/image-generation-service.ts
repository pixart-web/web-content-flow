import "server-only";

import { createHash, randomInt } from "node:crypto";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  fluxWorkflow,
  IMAGE_MODEL,
  IMAGE_SIZES,
  type ImageGenerationRecord,
  ImageGenerationParamsSchema,
} from "@/domain/image-generation/flux-workflow";
import { saveAsset } from "@/server/assets/asset-service";
import {
  comfyFile,
  comfyPoll,
  comfyStatus,
  comfySubmit,
} from "@/server/video/comfyui-client";

// Fase 12: generate locally and keep a history with model, parameters and
// image. Each image is an asset; its record is an activity event that
// points at it, so the history needs no new table.

export const IMAGE_EVENT = "image.generated";

type Clock = { now: () => number; sleep: (ms: number) => Promise<void> };
const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export async function generateImage(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    params: unknown;
    baseUrl: string;
    timeoutMs?: number;
    clock?: Clock;
  },
) {
  const parsed = ImageGenerationParamsSchema.safeParse(input.params);
  if (!parsed.success)
    return {
      ok: false as const,
      message: "Write a prompt of at least 3 characters.",
    };
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project) return { ok: false as const, message: "Project not found." };
  const status = await comfyStatus(input.baseUrl);
  if (!status.ok)
    return {
      ok: false as const,
      message: `${status.error} Start ComfyUI to generate images.`,
    };
  const clock = input.clock ?? realClock;
  const seed = parsed.data.seed ?? randomInt(0, 2 ** 47);
  const params = { ...parsed.data, seed };
  const started = clock.now();
  let promptId: string;
  try {
    promptId = await comfySubmit(
      input.baseUrl,
      fluxWorkflow(params, `wcf/${project.id}`),
    );
  } catch (error) {
    return {
      ok: false as const,
      message:
        error instanceof Error ? error.message : "ComfyUI refused the request.",
    };
  }
  const deadline = started + (input.timeoutMs ?? 10 * 60_000);
  for (;;) {
    const poll = await comfyPoll(input.baseUrl, promptId);
    if (poll.state === "failed")
      return { ok: false as const, message: poll.error };
    if (poll.state === "done") {
      const response = await comfyFile(input.baseUrl, poll.file);
      if (!response.ok)
        return {
          ok: false as const,
          message: "The image could not be read from ComfyUI.",
        };
      const bytes = new Uint8Array(await response.arrayBuffer());
      const { width, height } = IMAGE_SIZES[params.size];
      const record: ImageGenerationRecord = {
        model: IMAGE_MODEL.id,
        modelLabel: IMAGE_MODEL.label,
        licence: IMAGE_MODEL.licence,
        prompt: params.prompt,
        size: params.size,
        width,
        height,
        steps: params.steps,
        seed,
        sampler: "euler",
        cfg: 1,
        promptId,
        durationMs: clock.now() - started,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
      const saved = await saveAsset(prisma, {
        userId: input.userId,
        projectId: project.id,
        fileName: `generated-${seed}.png`,
        bytes,
        kind: "IMAGE",
        role: "generated",
      });
      if (!saved.ok)
        return { ok: false as const, message: saved.error.message };
      await prisma.activityEvent.create({
        data: {
          projectId: project.id,
          actorUserId: input.userId,
          kind: IMAGE_EVENT,
          subjectType: "Asset",
          subjectId: saved.value.id,
          summary: `Image generated with ${IMAGE_MODEL.label}`,
          metadata: record as unknown as Prisma.InputJsonValue,
        },
      });
      return { ok: true as const, assetId: saved.value.id, record };
    }
    if (clock.now() > deadline)
      return { ok: false as const, message: "ComfyUI took too long." };
    await clock.sleep(1000);
  }
}

// The history: newest first, with the image if it still exists.
export async function listGeneratedImages(
  prisma: PrismaClient,
  input: { userId: string; projectId: string },
) {
  const events = await prisma.activityEvent.findMany({
    where: {
      projectId: input.projectId,
      project: { userId: input.userId },
      kind: IMAGE_EVENT,
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  const assets = await prisma.asset.findMany({
    where: {
      id: {
        in: events.flatMap((event) =>
          event.subjectId ? [event.subjectId] : [],
        ),
      },
    },
    select: { id: true, sha256: true, name: true },
  });
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return events.map((event) => {
    const asset = event.subjectId ? byId.get(event.subjectId) : undefined;
    const record = event.metadata as unknown as ImageGenerationRecord;
    return {
      id: event.id,
      createdAt: event.createdAt,
      record,
      asset: asset ?? null,
      // The asset may have been edited since; the record keeps the original hash.
      edited: asset ? asset.sha256 !== record.sha256 : false,
    };
  });
}
