"use server";

import { revalidatePath } from "next/cache";

import type { FormState } from "@/components/shared/action-form";
import { WorkflowRuleInputSchema } from "@/domain/automation/automation";
import { WorkflowStatusSchema } from "@/domain/workflow/content-workflow";
import type { Prisma } from "@/generated/prisma/client";
import { requireProjectOwner } from "@/server/auth/authorization";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  deleteTask,
  runTaskNow,
  saveScheduledTask,
  setTaskEnabled,
} from "@/server/automation/scheduler";
import { changeContentStatus } from "@/server/services/content-workflow-service";

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
};
const workflowPath = (projectId: string) =>
  `/app/projects/${projectId}/workflow`;

export async function saveRuleAction(
  projectId: string,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireProjectOwner(projectId);
  const action = text(formData, "action");
  const days = text(formData, "days");
  const parsed = WorkflowRuleInputSchema.safeParse({
    name: text(formData, "name"),
    trigger: "STATUS_CHANGED",
    ...(text(formData, "module") ? { module: text(formData, "module") } : {}),
    action,
    config: {
      toStatus: text(formData, "toStatus"),
      ...(text(formData, "message")
        ? { message: text(formData, "message") }
        : {}),
      ...(action === "SET_DUE_DATE" && days !== ""
        ? { days: Number(days) }
        : {}),
      ...(action === "REPURPOSE" && text(formData, "target")
        ? { target: text(formData, "target") }
        : {}),
    },
  });
  if (!parsed.success)
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the rule.",
    };
  const prisma = getPrisma();
  const count = await prisma.workflowRule.count({ where: { projectId } });
  if (count >= 50)
    return { ok: false, message: "A project can have up to 50 rules." };
  await prisma.workflowRule.create({
    data: {
      projectId,
      name: parsed.data.name,
      trigger: parsed.data.trigger,
      module: parsed.data.module ?? null,
      action: parsed.data.action,
      config: parsed.data.config as Prisma.InputJsonValue,
    },
  });
  revalidatePath(workflowPath(projectId));
  return { ok: true, message: "Rule saved." };
}

export async function changeRuleAction(input: {
  projectId: string;
  ruleId: string;
  enabled?: boolean;
  remove?: boolean;
}) {
  await requireProjectOwner(input.projectId);
  const prisma = getPrisma();
  if (input.remove)
    await prisma.workflowRule.deleteMany({
      where: { id: input.ruleId, projectId: input.projectId },
    });
  else if (input.enabled !== undefined)
    await prisma.workflowRule.updateMany({
      where: { id: input.ruleId, projectId: input.projectId },
      data: { enabled: input.enabled },
    });
  revalidatePath(workflowPath(input.projectId));
}

export async function saveTaskAction(
  projectId: string,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { userId } = await requireProjectOwner(projectId);
  const kind = text(formData, "kind");
  const config =
    kind === "DUE_DIGEST"
      ? { kind, days: Number(text(formData, "days") || 3) }
      : kind === "WORDPRESS_SYNC"
        ? { kind }
        : kind === "CONTENT_BATCH"
          ? {
              kind,
              type: text(formData, "batchType"),
              ...(text(formData, "batchType") === "SOCIAL_POST"
                ? { platform: text(formData, "platform") || "LINKEDIN" }
                : {}),
              topics: text(formData, "topics")
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean),
            }
          : {
              kind: "AGENT_REVIEW",
              area: text(formData, "area"),
              maxProposals: Number(text(formData, "maxProposals") || 3),
            };
  const firstRun = text(formData, "firstRunAt");
  const result = await saveScheduledTask(getPrisma(), {
    userId,
    projectId,
    task: {
      name: text(formData, "name"),
      frequency: text(formData, "frequency"),
      firstRunAt: firstRun || new Date().toISOString(),
      config,
      ...(text(formData, "afterTaskId")
        ? { afterTaskId: text(formData, "afterTaskId") }
        : {}),
    },
  });
  revalidatePath(workflowPath(projectId));
  revalidatePath("/app/automation");
  return result.ok
    ? { ok: true, message: "Task scheduled. The worker runs it when due." }
    : { ok: false, message: result.error.message };
}

export async function changeTaskAction(input: {
  projectId: string;
  taskId: string;
  run?: boolean;
  enabled?: boolean;
  remove?: boolean;
}) {
  const { userId } = await requireProjectOwner(input.projectId);
  const prisma = getPrisma();
  if (input.remove) await deleteTask(prisma, userId, input.taskId);
  else if (input.run) await runTaskNow(prisma, userId, input.taskId);
  else if (input.enabled !== undefined)
    await setTaskEnabled(prisma, userId, input.taskId, input.enabled);
  revalidatePath(workflowPath(input.projectId));
  revalidatePath("/app/automation");
}

/** Board bulk actions: move, set a due date, assign, for many items. */
export async function bulkBoardAction(
  projectId: string,
  _state: FormState,
  formData: FormData,
): Promise<FormState> {
  const { userId } = await requireProjectOwner(projectId);
  const ids = formData
    .getAll("itemIds")
    .filter((value): value is string => typeof value === "string")
    .slice(0, 200);
  if (!ids.length) return { ok: false, message: "Select at least one item." };
  const prisma = getPrisma();
  const items = await prisma.contentItem.findMany({
    where: { id: { in: ids }, projectId },
    select: { id: true, status: true },
  });
  const operation = text(formData, "operation");
  if (operation === "status") {
    const target = WorkflowStatusSchema.safeParse(text(formData, "status"));
    if (!target.success) return { ok: false, message: "Choose a status." };
    let moved = 0;
    let skipped = 0;
    for (const item of items) {
      const from = WorkflowStatusSchema.safeParse(item.status);
      if (!from.success || from.data === target.data) {
        skipped += 1;
        continue;
      }
      const result = await changeContentStatus(prisma, {
        userId,
        itemId: item.id,
        expectedStatus: from.data,
        status: target.data,
        note: "Bulk action",
      });
      if (result.ok) moved += 1;
      else skipped += 1;
    }
    revalidatePath(`/app/projects/${projectId}/board`);
    return {
      ok: moved > 0,
      message: `Moved ${moved}.${skipped ? ` ${skipped} could not take that step.` : ""}`,
    };
  }
  if (operation === "due") {
    const raw = text(formData, "dueDate");
    const due = raw ? new Date(`${raw}T17:00:00Z`) : null;
    if (raw && Number.isNaN(due?.getTime()))
      return { ok: false, message: "Choose a valid date." };
    const result = await prisma.contentItem.updateMany({
      where: { id: { in: items.map((item) => item.id) }, projectId },
      data: { dueDate: due },
    });
    revalidatePath(`/app/projects/${projectId}/board`);
    return { ok: true, message: `Updated ${result.count} due date(s).` };
  }
  if (operation === "assign") {
    const assignee = text(formData, "assignee").slice(0, 120) || null;
    const result = await prisma.contentItem.updateMany({
      where: { id: { in: items.map((item) => item.id) }, projectId },
      data: { assignee },
    });
    revalidatePath(`/app/projects/${projectId}/board`);
    return { ok: true, message: `Assigned ${result.count} item(s).` };
  }
  return { ok: false, message: "Choose what to do." };
}

export async function readNotificationAction(input: {
  notificationId?: string;
}) {
  const user = await requireUser("/app/notifications");
  const { markRead } =
    await import("@/server/notifications/notification-service");
  await markRead(getPrisma(), user.id, input.notificationId);
  revalidatePath("/app/notifications");
}
