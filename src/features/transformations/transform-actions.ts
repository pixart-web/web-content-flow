"use server";

import { revalidatePath } from "next/cache";

import {
  transformationSummary,
  TransformationRequestSchema,
} from "@/domain/transformations/transformations";
import { requireUser } from "@/server/auth/require-user";
import { checkGenerationRateLimit } from "@/server/security/generation-rate-limit";
import { queueContentTransformation } from "@/server/services/content-transformation-service";

export type TransformActionState = { ok: boolean; message: string } | null;

export async function transformContentAction(
  input: {
    projectId: string;
    itemId: string;
    expectedCurrentVersionId: string;
    path: string;
  },
  _previous: TransformActionState,
  formData: FormData,
): Promise<TransformActionState> {
  const user = await requireUser(input.path);
  const limited = await checkGenerationRateLimit(user.id);
  if (limited) return { ok: false, message: limited.error.message };
  const raw = Object.fromEntries(formData);
  const parsed = TransformationRequestSchema.safeParse(raw);
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the transformation.",
    };
  const result = await queueContentTransformation({
    userId: user.id,
    itemId: input.itemId,
    expectedCurrentVersionId: input.expectedCurrentVersionId,
    transformation: parsed.data,
  });
  revalidatePath(input.path);
  return result.ok
    ? {
        ok: true,
        message: `${transformationSummary(parsed.data)}: queued. A new version appears when it finishes.`,
      }
    : { ok: false, message: result.error.message };
}
