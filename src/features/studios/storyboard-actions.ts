"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";

import { getServerEnv } from "@/lib/env/server";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  createStoryboard,
  renderShotRun,
  reorderStoryboardRun,
} from "@/server/studios/storyboard-studio";
import { recordRun } from "@/server/studios/studio-runs";

const page = (projectId: string, query: Record<string, string>) =>
  `/app/projects/${projectId}/studios/storyboard?${new URLSearchParams(query)}`;

export async function createStoryboardAction(
  projectId: string,
  formData: FormData,
) {
  const user = await requireUser(page(projectId, {}));
  const itemId = String(formData.get("itemId") ?? "");
  const result = await createStoryboard(getPrisma(), {
    userId: user.id,
    projectId,
    title:
      String(formData.get("title") ?? "")
        .trim()
        .slice(0, 120) || "Untitled storyboard",
    ...(itemId ? { itemId } : { script: String(formData.get("script") ?? "") }),
  });
  redirect(
    result.ok
      ? page(projectId, { run: result.runId, message: "Storyboard created." })
      : page(projectId, { message: result.message }),
  );
}

export async function reorderStoryboardAction(
  projectId: string,
  runId: string,
  formData: FormData,
) {
  const user = await requireUser(page(projectId, {}));
  const order = [...formData.entries()]
    .filter(([key]) => key.startsWith("pos:"))
    .map(([key, value]) => ({ id: key.slice(4), pos: Number(value) }))
    .sort((a, b) => a.pos - b.pos)
    .map((entry) => entry.id);
  const result = await reorderStoryboardRun(getPrisma(), {
    userId: user.id,
    projectId,
    runId,
    order,
  });
  if (!result.ok)
    redirect(page(projectId, { run: runId, message: result.message }));
  redirect(
    page(projectId, {
      run: result.runId,
      message: result.broken.length
        ? `Reordered, but: ${result.broken.join(" ")}`
        : "Reordered. Every reference still resolves.",
    }),
  );
}

export async function renderShotAction(
  projectId: string,
  runId: string,
  sceneId: string,
) {
  const user = await requireUser(page(projectId, {}));
  const prisma = getPrisma();
  const started = await recordRun(prisma, {
    userId: user.id,
    projectId,
    tool: "shot",
    summary: `Rendering shot ${sceneId}`,
    metadata: { status: "rendering", runId, sceneId },
  });
  const baseUrl = getServerEnv().COMFYUI_BASE_URL;
  after(() =>
    renderShotRun(prisma, {
      userId: user.id,
      projectId,
      runId,
      sceneId,
      baseUrl,
      seed: Math.floor(Math.random() * 2 ** 31),
      startedId: started.id,
    }),
  );
  redirect(
    page(projectId, {
      run: runId,
      message: `Rendering ${sceneId} with ComfyUI. This takes a few minutes; reload to see it.`,
    }),
  );
}
