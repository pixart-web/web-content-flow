"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/shared/action-form";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { saveOverride } from "@/server/prompts/prompt-library-service";

export async function savePromptOverrideAction(
  promptKey: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser("/app/settings/prompts");
  const instructions = String(formData.get("instructions") ?? "");
  const ok = await saveOverride(getPrisma(), user.id, {
    promptKey,
    instructions,
    enabled: formData.get("enabled") === "on",
  });
  if (!ok) return { ok: false, message: "This prompt cannot be changed." };
  revalidatePath("/app/settings/prompts");
  return {
    ok: true,
    message: instructions.trim()
      ? "Saved. Used from the next generation."
      : "Removed.",
  };
}
