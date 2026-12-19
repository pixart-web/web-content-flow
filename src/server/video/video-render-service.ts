import "server-only";

import { randomInt } from "node:crypto";
import { rm } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  DEFAULT_NEGATIVE_PROMPT,
  fillWorkflow,
  framesFor,
} from "@/domain/video-render/comfy-workflow";
import {
  dimensionsFor,
  estimateMiniMaxCost,
  type Quality,
  type RenderRequest,
  STEPS,
} from "@/domain/video-render/render-options";
import type { Result } from "@/lib/result/result";
import { isUniqueViolation } from "@/server/services/job-idempotency";

import { comfyFile, comfyPoll, comfySubmit } from "./comfyui-client";
import { mediaPath, saveResponse } from "./media-store";
import { miniMaxCreate, miniMaxPoll } from "./minimax-client";
import { getMiniMaxKey, getVideoSettings } from "./video-settings";

// Renders run in the web server process: a render is a row, and a driver
// loop submits it, polls the provider and downloads the file. Rows that are
// still RUNNING after a restart are picked up again by resumeRenders.
//
// Status follows the Job contract (studio-contracts): QUEUED → RUNNING →
// SUCCEEDED | FAILED | CANCELLED. Every write is conditional on the status
// it leaves, so a cancel that lands while the provider finishes stays
// cancelled and its file is not kept. "Check again" is the one deliberate
// exception (FAILED → RUNNING) for a provider that finished late.

const POLL_MS = 5_000;
// Counted from when this process starts driving the render. A local video
// model on a laptop is slow (a standard Wan clip is ~1 h on an M4).
const MAX_MS = { comfyui: 4 * 60 * 60_000, minimax: 60 * 60_000 } as const;
const driving = new Set<string>();
// Assemblies started by this process (see assembly-service).
export const runningAssemblies = new Set<string>();

type RenderError = { code: "NOT_FOUND" | "UNAVAILABLE"; message: string };

export async function createRender(
  prisma: PrismaClient,
  input: {
    userId: string;
    itemId: string;
    request: RenderRequest;
    // From the submitted form: the same request twice makes one render.
    requestId?: string | undefined;
  },
): Promise<Result<{ id: string; repeated: boolean }, RenderError>> {
  const item = await prisma.contentItem.findFirst({
    where: {
      id: input.itemId,
      module: "VIDEO",
      project: { userId: input.userId },
    },
    select: { id: true, projectId: true },
  });
  if (!item)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This video no longer exists." },
    };
  const { request } = input;
  const settings = await getVideoSettings(prisma, input.userId);
  if (request.provider === "minimax" && !settings.minimax.configured)
    return {
      ok: false,
      error: {
        code: "UNAVAILABLE",
        message: "Add a MiniMax API key in Settings → Video first.",
      },
    };
  const idempotencyKey = input.requestId ? `render:${input.requestId}` : null;
  let render: { id: string };
  try {
    render = await prisma.videoRender.create({
      data: {
        idempotencyKey,
        projectId: item.projectId,
        contentItemId: item.id,
        actorUserId: input.userId,
        provider: request.provider,
        model:
          request.provider === "minimax"
            ? request.model
            : settings.comfy.workflowName,
        label: request.label,
        prompt: request.prompt,
        params: {
          clipKey: request.clipKey,
          durationSeconds: request.durationSeconds,
          ratio: request.ratio,
          resolution: request.resolution,
          generateAudio: request.generateAudio,
          quality: request.quality,
        },
        estimatedCostUsd:
          request.provider === "minimax"
            ? estimateMiniMaxCost(
                request.model,
                request.resolution,
                request.durationSeconds,
              )
            : 0,
      },
      select: { id: true },
    });
  } catch (error) {
    if (!idempotencyKey || !isUniqueViolation(error)) throw error;
    const existing = await prisma.videoRender.findUnique({
      where: {
        projectId_idempotencyKey: { projectId: item.projectId, idempotencyKey },
      },
      select: { id: true },
    });
    if (!existing) throw error;
    return { ok: true, value: { id: existing.id, repeated: true } };
  }
  void driveRender(prisma, render.id);
  return { ok: true, value: { id: render.id, repeated: false } };
}

async function fail(prisma: PrismaClient, id: string, message: string) {
  await prisma.videoRender.updateMany({
    where: { id, status: { in: ["QUEUED", "RUNNING"] } },
    data: {
      status: "FAILED",
      errorMessage: message.slice(0, 1000),
      completedAt: new Date(),
    },
  });
}

export async function driveRender(prisma: PrismaClient, id: string) {
  if (driving.has(id)) return;
  driving.add(id);
  try {
    const render = await prisma.videoRender.findUnique({ where: { id } });
    if (!render || !["QUEUED", "RUNNING"].includes(render.status)) return;
    // Final-video assemblies run once in the process that started them.
    if (render.provider === "ffmpeg") {
      if (!runningAssemblies.has(id))
        await fail(prisma, id, "The assembly was interrupted. Start it again.");
      return;
    }
    const params = render.params as {
      durationSeconds: number;
      ratio: Parameters<typeof dimensionsFor>[0];
      resolution: string;
      generateAudio: boolean;
      quality?: Quality;
    };
    const userId = render.actorUserId ?? "";
    const settings = await getVideoSettings(prisma, userId);
    let taskId = render.providerTaskId;
    let apiKey: string | null = null;
    if (render.provider === "minimax") {
      apiKey = await getMiniMaxKey(prisma, userId);
      if (!apiKey) return fail(prisma, id, "The MiniMax API key was removed.");
    }
    if (!taskId) {
      if (render.provider === "minimax")
        taskId = await miniMaxCreate(apiKey!, {
          model: render.model,
          prompt: render.prompt,
          resolution: params.resolution,
          durationSeconds: params.durationSeconds,
          ratio: params.ratio,
          generateAudio: params.generateAudio,
        });
      else {
        const quality = params.quality ?? "standard";
        const { width, height } = dimensionsFor(params.ratio, quality);
        const fps = settings.comfy.fps;
        taskId = await comfySubmit(
          settings.comfy.baseUrl,
          fillWorkflow(settings.comfy.workflow, {
            prompt: render.prompt,
            negativePrompt: DEFAULT_NEGATIVE_PROMPT,
            seed: randomInt(0, 2 ** 31),
            width,
            height,
            frames: framesFor(params.durationSeconds, fps),
            fps,
            steps: STEPS[quality],
          }),
        );
      }
      const started = await prisma.videoRender.updateMany({
        where: { id, status: "QUEUED" },
        data: { status: "RUNNING", providerTaskId: taskId },
      });
      if (started.count === 0) {
        // Cancelled while submitting: keep the task id for the record.
        await prisma.videoRender.updateMany({
          where: { id, providerTaskId: null },
          data: { providerTaskId: taskId },
        });
        return;
      }
    }
    const started = Date.now();
    const limit =
      render.provider === "minimax" ? MAX_MS.minimax : MAX_MS.comfyui;
    while (Date.now() - started < limit) {
      const current = await prisma.videoRender.findUnique({
        where: { id },
        select: { status: true },
      });
      if (current?.status !== "RUNNING") return;
      let response: Response | null = null;
      let extension = "mp4";
      if (render.provider === "minimax") {
        const poll = await miniMaxPoll(apiKey!, taskId);
        if (poll.state === "failed") return fail(prisma, id, poll.error);
        if (poll.state === "done") response = await fetch(poll.url);
      } else {
        const poll = await comfyPoll(settings.comfy.baseUrl, taskId);
        if (poll.state === "failed") return fail(prisma, id, poll.error);
        if (poll.state === "done") {
          extension = poll.file.filename.split(".").pop() ?? "mp4";
          response = await comfyFile(settings.comfy.baseUrl, poll.file);
        }
      }
      if (response) {
        const saved = await saveResponse(
          response,
          `renders/${render.projectId}/${id}.${extension.toLocaleLowerCase()}`,
        );
        const done = await prisma.videoRender.updateMany({
          where: { id, status: "RUNNING" },
          data: {
            status: "SUCCEEDED",
            outputFile: saved.file,
            outputBytes: saved.bytes,
            completedAt: new Date(),
          },
        });
        // Cancelled meanwhile: no result is kept for a cancelled render.
        if (done.count === 0) await rm(mediaPath(saved.file), { force: true });
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
    await fail(
      prisma,
      id,
      `Still not finished after ${Math.round(limit / 60_000)} minutes. Use “Check again” if the provider is still working on it.`,
    );
  } catch (error) {
    await fail(
      prisma,
      id,
      error instanceof Error ? error.message : "The render failed.",
    ).catch(() => undefined);
  } finally {
    driving.delete(id);
  }
}

/** Picks up renders left QUEUED or RUNNING (after a restart). */
export async function resumeRenders(prisma: PrismaClient, projectId: string) {
  const pending = await prisma.videoRender.findMany({
    where: { projectId, status: { in: ["QUEUED", "RUNNING"] } },
    select: { id: true },
  });
  for (const { id } of pending) void driveRender(prisma, id);
}

/** Polls a failed render again (the provider may have finished late). */
export async function checkRenderAgain(
  prisma: PrismaClient,
  input: { userId: string; renderId: string },
) {
  const { count } = await prisma.videoRender.updateMany({
    where: {
      id: input.renderId,
      status: "FAILED",
      providerTaskId: { not: null },
      project: { userId: input.userId },
    },
    data: { status: "RUNNING", errorMessage: null, completedAt: null },
  });
  if (count > 0) void driveRender(prisma, input.renderId);
}

export async function cancelRender(
  prisma: PrismaClient,
  input: { userId: string; renderId: string },
) {
  await prisma.videoRender.updateMany({
    where: {
      id: input.renderId,
      status: { in: ["QUEUED", "RUNNING"] },
      project: { userId: input.userId },
    },
    data: {
      status: "CANCELLED",
      errorMessage: "Cancelled here (the provider may still finish it).",
      completedAt: new Date(),
    },
  });
}

export async function deleteRender(
  prisma: PrismaClient,
  input: { userId: string; renderId: string },
) {
  const render = await prisma.videoRender.findFirst({
    where: { id: input.renderId, project: { userId: input.userId } },
    select: { id: true, outputFile: true, status: true },
  });
  if (!render || ["QUEUED", "RUNNING"].includes(render.status)) return;
  if (render.outputFile)
    await rm(mediaPath(render.outputFile), { force: true });
  await prisma.videoRender.delete({ where: { id: render.id } });
}
