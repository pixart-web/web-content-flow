"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import type { FormState } from "@/components/shared/action-form";
import { REPURPOSE_TARGETS } from "@/domain/repurpose/repurpose";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { addMemory } from "@/server/memory/memory-service";
import { repurposeContent } from "@/server/services/repurpose-service";
import { checkGenerationRateLimit } from "@/server/security/generation-rate-limit";

const TaskSchema = z.object({
  dueDate: z
    .string()
    .trim()
    .refine((v) => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date.")
    .transform((v) => (v ? new Date(`${v}T12:00:00Z`) : null)),
  assignee: z
    .string()
    .trim()
    .max(80, "Use at most 80 characters.")
    .transform((v) => v || null),
});

export async function updateTaskAction(
  input: { itemId: string; path: string },
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(input.path);
  const parsed = TaskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the task.",
    };
  const prisma = getPrisma();
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: user.id } },
  });
  if (!item) return { ok: false, message: "This content no longer exists." };
  await prisma.contentItem.update({
    where: { id: item.id },
    data: parsed.data,
  });
  await prisma.activityEvent.create({
    data: {
      projectId: item.projectId,
      actorUserId: user.id,
      kind: "content.task_updated",
      subjectType: "ContentItem",
      subjectId: item.id,
      summary: `Task updated: ${item.title}${parsed.data.dueDate ? ` · due ${parsed.data.dueDate.toISOString().slice(0, 10)}` : ""}${parsed.data.assignee ? ` · ${parsed.data.assignee}` : ""}`,
    },
  });
  revalidatePath(input.path);
  revalidatePath(`/app/projects/${item.projectId}/board`);
  return { ok: true, message: "Saved." };
}

export async function repurposeAction(
  input: { itemId: string; path: string },
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(input.path);
  const limited = await checkGenerationRateLimit(user.id);
  if (limited) return { ok: false, message: limited.error.message };
  const target = String(formData.get("target") ?? "");
  const result = await repurposeContent(getPrisma(), {
    userId: user.id,
    itemId: input.itemId,
    request: { target, platforms: formData.getAll("platforms").map(String) },
  });
  if (!result.ok) return { ok: false, message: result.error.message };
  revalidatePath(input.path);
  const label =
    REPURPOSE_TARGETS[target as keyof typeof REPURPOSE_TARGETS]?.label ??
    "content";
  return {
    ok: true,
    message: `${label}: ${result.value.jobIds.length === 1 ? "1 piece" : `${result.value.jobIds.length} pieces`} queued. They appear in the Library as drafts.`,
  };
}

export async function rememberAction(
  input: { projectId: string; path: string },
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser(input.path);
  const result = await addMemory(getPrisma(), {
    userId: user.id,
    projectId: input.projectId,
    kind: String(formData.get("kind") ?? "PREFERENCE"),
    text: String(formData.get("text") ?? ""),
    source: "MANUAL",
  });
  if (!result.ok) return { ok: false, message: result.error };
  revalidatePath(`/app/projects/${input.projectId}/memory`);
  return { ok: true, message: "Remembered for future generations." };
}
