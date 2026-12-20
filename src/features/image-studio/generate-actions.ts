"use server";

import { revalidatePath } from "next/cache";

import { getServerEnv } from "@/lib/env/server";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { generateImage } from "@/server/image-generation/image-generation-service";

export type GenerateState = { error?: string; assetId?: string } | null;

export async function generateImageAction(
  projectId: string,
  _state: GenerateState,
  formData: FormData,
): Promise<GenerateState> {
  const user = await requireUser(`/app/projects/${projectId}/images`);
  const seed = String(formData.get("seed") ?? "").trim();
  const result = await generateImage(getPrisma(), {
    userId: user.id,
    projectId,
    baseUrl: getServerEnv().COMFYUI_BASE_URL,
    params: {
      prompt: String(formData.get("prompt") ?? ""),
      size: String(formData.get("size") ?? "square"),
      steps: Number(formData.get("steps") ?? 4),
      ...(seed ? { seed: Number(seed) } : {}),
    },
  });
  if (!result.ok) return { error: result.message };
  revalidatePath(`/app/projects/${projectId}/images`);
  return { assetId: result.assetId };
}
