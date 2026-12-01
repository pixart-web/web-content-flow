"use server";

import { revalidatePath } from "next/cache";

import { WorkflowStatusSchema } from "@/domain/workflow/content-workflow";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { changeContentStatus } from "@/server/services/content-workflow-service";

/** Form action: move one content item along the production workflow. */
export async function changeContentStatusAction(formData: FormData) {
  const user = await requireUser("/app");
  const itemId = String(formData.get("itemId") ?? "");
  const expected = WorkflowStatusSchema.safeParse(formData.get("from"));
  const next = WorkflowStatusSchema.safeParse(formData.get("to"));
  if (!itemId || !expected.success || !next.success) return;
  const result = await changeContentStatus(getPrisma(), {
    userId: user.id,
    itemId,
    expectedStatus: expected.data,
    status: next.data,
  });
  if (result.ok) {
    const base = `/app/projects/${result.value.projectId}`;
    // Board, library, item pages and the dashboards all show the status.
    revalidatePath(base, "layout");
    revalidatePath("/app", "layout");
  }
}
