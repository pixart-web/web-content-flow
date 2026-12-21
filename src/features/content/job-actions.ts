"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { cancelJob, type CancelOutcome } from "@/server/jobs/job-engine";

const Ids = z.object({
  projectId: z.string().min(1),
  jobId: z.string().min(1),
});

// Fase 04: cancel a generation job from its progress card. A waiting job
// stops at once; a running one stops before it saves anything.
export async function cancelGenerationJobAction(
  projectId: string,
  jobId: string,
): Promise<CancelOutcome> {
  const parsed = Ids.safeParse({ projectId, jobId });
  if (!parsed.success) return "NOT_FOUND";
  const user = await requireUser(`/app/projects/${parsed.data.projectId}`);
  const outcome = await cancelJob(getPrisma(), {
    userId: user.id,
    ref: { kind: "generation", id: parsed.data.jobId },
  });
  revalidatePath(`/app/projects/${parsed.data.projectId}`, "layout");
  return outcome;
}
