"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  MINIMAX_MODELS,
  RenderRequestSchema,
} from "@/domain/video-render/render-options";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  cancelRender,
  checkRenderAgain,
  createRender,
  deleteRender,
} from "@/server/video/video-render-service";
import {
  saveComfySettings,
  saveMiniMaxSettings,
} from "@/server/video/video-settings";
import { miniMaxCheckKey } from "@/server/video/minimax-client";
import { assembleFinalVideo } from "@/server/video/assembly-service";

export type RenderActionState = { ok: boolean; message: string } | null;

// One id per rendered form: a double click or a retried request reuses it.
const requestIdOf = (formData: FormData) =>
  z
    .uuid()
    .optional()
    .catch(undefined)
    .parse(formData.get("requestId") ?? undefined);

export async function createRenderAction(
  input: { projectId: string; itemId: string },
  _previous: RenderActionState,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser(`/app/projects/${input.projectId}`);
  const parsed = RenderRequestSchema.safeParse({
    ...Object.fromEntries(formData),
    generateAudio: formData.get("generateAudio") === "on",
  });
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the render options.",
    };
  const result = await createRender(getPrisma(), {
    userId: user.id,
    itemId: input.itemId,
    request: parsed.data,
    requestId: requestIdOf(formData),
  });
  revalidatePath(`/app/projects/${input.projectId}`, "layout");
  return result.ok
    ? { ok: true, message: `Rendering “${parsed.data.label}”…` }
    : { ok: false, message: result.error.message };
}

export async function cancelRenderAction(projectId: string, renderId: string) {
  const user = await requireUser(`/app/projects/${projectId}`);
  await cancelRender(getPrisma(), { userId: user.id, renderId });
  revalidatePath(`/app/projects/${projectId}`, "layout");
}

export async function checkRenderAgainAction(
  projectId: string,
  renderId: string,
) {
  const user = await requireUser(`/app/projects/${projectId}`);
  await checkRenderAgain(getPrisma(), { userId: user.id, renderId });
  revalidatePath(`/app/projects/${projectId}`, "layout");
}

export async function deleteRenderAction(projectId: string, renderId: string) {
  const user = await requireUser(`/app/projects/${projectId}`);
  await deleteRender(getPrisma(), { userId: user.id, renderId });
  revalidatePath(`/app/projects/${projectId}`, "layout");
}

export async function saveComfySettingsAction(
  _previous: RenderActionState,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser("/app/settings/video");
  const baseUrl = String(formData.get("baseUrl") ?? "").trim();
  const workflowJson = String(formData.get("workflowJson") ?? "").trim();
  if (baseUrl && !z.url().safeParse(baseUrl).success)
    return { ok: false, message: "The ComfyUI address is not a URL." };
  try {
    await saveComfySettings(getPrisma(), user.id, {
      baseUrl: baseUrl || undefined,
      workflowJson: workflowJson || undefined,
      workflowName:
        String(formData.get("workflowName") ?? "").trim() || undefined,
      resetWorkflow: formData.get("reset") === "on",
      starter: z
        .enum(["wan22", "ltxv"])
        .optional()
        .parse(formData.get("starter") || undefined),
    });
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Could not save.",
    };
  }
  revalidatePath("/app/settings/video");
  return { ok: true, message: "ComfyUI settings saved." };
}

export async function saveMiniMaxSettingsAction(
  _previous: RenderActionState,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser("/app/settings/video");
  const model = z.enum(MINIMAX_MODELS).safeParse(formData.get("model"));
  const apiKey = String(formData.get("apiKey") ?? "").trim();
  const removeKey = formData.get("removeKey") === "on";
  if (!model.success) return { ok: false, message: "Choose a model." };
  if (apiKey && !(await miniMaxCheckKey(apiKey).catch(() => false)))
    return { ok: false, message: "MiniMax rejected this API key." };
  await saveMiniMaxSettings(getPrisma(), user.id, {
    model: model.data,
    apiKey: apiKey || undefined,
    removeKey,
  });
  revalidatePath("/app/settings/video");
  return {
    ok: true,
    message: removeKey ? "MiniMax key removed." : "MiniMax settings saved.",
  };
}

export async function assembleVideoAction(
  input: { projectId: string; itemId: string },
  _previous: RenderActionState,
  formData: FormData,
): Promise<RenderActionState> {
  const user = await requireUser(`/app/projects/${input.projectId}`);
  const audio = String(formData.get("audioAssetId") ?? "").trim();
  const result = await assembleFinalVideo(getPrisma(), {
    userId: user.id,
    itemId: input.itemId,
    subtitles: formData.get("subtitles") === "on",
    requestId: requestIdOf(formData),
    ...(audio ? { audioAssetId: audio } : {}),
  });
  revalidatePath(`/app/projects/${input.projectId}`, "layout");
  if (!result.ok) return { ok: false, message: result.error.message };
  return {
    ok: true,
    message: result.value.missing.length
      ? `Assembling without ${result.value.missing.join(", ")} (not rendered yet)…`
      : "Assembling the final video…",
  };
}
