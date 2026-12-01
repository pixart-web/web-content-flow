import "server-only";

import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  type ComfyWorkflow,
  LTXV_STARTER_WORKFLOW,
  parseWorkflow,
} from "@/domain/video-render/comfy-workflow";
import { MINIMAX_MODELS } from "@/domain/video-render/render-options";
import { getServerEnv } from "@/lib/env/server";

import { open, seal } from "./secret-box";

const ComfyConfigSchema = z
  .object({
    baseUrl: z.url().optional(),
    workflowName: z.string().max(120).optional(),
    workflowJson: z.string().max(2_000_000).optional(),
    fps: z.number().int().min(8).max(30).default(24),
  })
  .strip();
const MiniMaxConfigSchema = z
  .object({ model: z.enum(MINIMAX_MODELS).default("MiniMax-H3-Lite") })
  .strip();

export type VideoSettings = {
  comfy: {
    baseUrl: string;
    workflow: ComfyWorkflow;
    workflowName: string;
    custom: boolean;
    fps: number;
  };
  minimax: {
    configured: boolean;
    model: (typeof MINIMAX_MODELS)[number];
    keyHint: string | null;
  };
};

export async function getVideoSettings(
  prisma: PrismaClient,
  userId: string,
): Promise<VideoSettings> {
  const rows = await prisma.userIntegration.findMany({
    where: { userId, provider: { in: ["comfyui", "minimax"] } },
  });
  const comfyRow = rows.find((row) => row.provider === "comfyui");
  const miniRow = rows.find((row) => row.provider === "minimax");
  const comfy = ComfyConfigSchema.parse(comfyRow?.config ?? {});
  const mini = MiniMaxConfigSchema.parse(miniRow?.config ?? {});
  let workflow = LTXV_STARTER_WORKFLOW;
  let custom = false;
  if (comfy.workflowJson) {
    try {
      workflow = parseWorkflow(comfy.workflowJson);
      custom = true;
    } catch {
      // A stored workflow that no longer parses falls back to the starter.
    }
  }
  const key = miniRow?.encryptedSecret
    ? safeOpen(miniRow.encryptedSecret)
    : null;
  return {
    comfy: {
      baseUrl: comfy.baseUrl ?? getServerEnv().COMFYUI_BASE_URL,
      workflow,
      workflowName: custom
        ? (comfy.workflowName ?? "Custom workflow")
        : "LTX-Video starter (text to video)",
      custom,
      fps: comfy.fps,
    },
    minimax: {
      configured: Boolean(key),
      model: mini.model,
      keyHint: key ? `…${key.slice(-4)}` : null,
    },
  };
}

function safeOpen(sealed: string): string | null {
  try {
    return open(sealed, getServerEnv().AUTH_SECRET);
  } catch {
    return null;
  }
}

export async function getMiniMaxKey(
  prisma: PrismaClient,
  userId: string,
): Promise<string | null> {
  const row = await prisma.userIntegration.findUnique({
    where: { userId_provider: { userId, provider: "minimax" } },
  });
  return row?.encryptedSecret ? safeOpen(row.encryptedSecret) : null;
}

export async function saveComfySettings(
  prisma: PrismaClient,
  userId: string,
  input: {
    baseUrl?: string | undefined;
    workflowJson?: string | undefined;
    workflowName?: string | undefined;
    resetWorkflow?: boolean;
  },
) {
  const current = await prisma.userIntegration.findUnique({
    where: { userId_provider: { userId, provider: "comfyui" } },
  });
  const previous = ComfyConfigSchema.parse(current?.config ?? {});
  if (input.workflowJson) parseWorkflow(input.workflowJson);
  const config = {
    ...previous,
    ...(input.baseUrl ? { baseUrl: input.baseUrl } : {}),
    ...(input.workflowJson
      ? {
          workflowJson: input.workflowJson,
          workflowName: input.workflowName || "Custom workflow",
        }
      : {}),
  };
  if (input.resetWorkflow) {
    delete config.workflowJson;
    delete config.workflowName;
  }
  await prisma.userIntegration.upsert({
    where: { userId_provider: { userId, provider: "comfyui" } },
    create: { userId, provider: "comfyui", config },
    update: { config },
  });
}

export async function saveMiniMaxSettings(
  prisma: PrismaClient,
  userId: string,
  input: {
    apiKey?: string | undefined;
    model: (typeof MINIMAX_MODELS)[number];
    removeKey?: boolean;
  },
) {
  const encryptedSecret = input.removeKey
    ? null
    : input.apiKey
      ? seal(input.apiKey, getServerEnv().AUTH_SECRET)
      : undefined;
  await prisma.userIntegration.upsert({
    where: { userId_provider: { userId, provider: "minimax" } },
    create: {
      userId,
      provider: "minimax",
      config: { model: input.model },
      encryptedSecret: encryptedSecret ?? null,
    },
    update: {
      config: { model: input.model },
      ...(encryptedSecret !== undefined ? { encryptedSecret } : {}),
    },
  });
}
