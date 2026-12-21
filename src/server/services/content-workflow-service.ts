import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  canTransition,
  transitionSummary,
  type WorkflowStatus,
} from "@/domain/workflow/content-workflow";
import { approvalBlockers } from "@/domain/strategy/strategy-plan";
import type { Result } from "@/lib/result/result";

type WorkflowError = {
  code: "NOT_FOUND" | "INVALID_TRANSITION" | "CONFLICT" | "BLOCKED";
  message: string;
};

/**
 * Moves a content item to another workflow status and records it in the
 * activity history, in one transaction. `expectedStatus` guards against two
 * people (or two windows) acting on the same item.
 */
export async function changeContentStatus(
  prisma: PrismaClient,
  input: {
    userId: string;
    itemId: string;
    expectedStatus: WorkflowStatus;
    status: WorkflowStatus;
    note?: string | undefined;
    fromAutomation?: boolean;
  },
): Promise<Result<{ projectId: string }, WorkflowError>> {
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
    select: {
      id: true,
      projectId: true,
      title: true,
      status: true,
      module: true,
      type: true,
      currentVersion: { select: { snapshot: true } },
    },
  });
  if (!item)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This content no longer exists." },
    };
  if (!canTransition(input.expectedStatus, input.status))
    return {
      ok: false,
      error: {
        code: "INVALID_TRANSITION",
        message: "That step is not available for this content.",
      },
    };
  // Fase 07: a plan is approved only when it is complete enough to act on.
  if (input.status === "APPROVED") {
    const blockers = approvalBlockers(
      item.module,
      item.type,
      item.currentVersion?.snapshot ?? null,
    );
    if (blockers.length > 0)
      return {
        ok: false,
        error: { code: "BLOCKED", message: blockers.join(" ") },
      };
  }
  const updated = await prisma.$transaction(async (tx) => {
    const { count } = await tx.contentItem.updateMany({
      where: { id: item.id, status: input.expectedStatus },
      data: { status: input.status },
    });
    if (count === 0) return false;
    await tx.activityEvent.create({
      data: {
        projectId: item.projectId,
        actorUserId: input.userId,
        kind: "content.status",
        subjectType: "CONTENT_ITEM",
        subjectId: item.id,
        summary: transitionSummary(
          item.title,
          input.expectedStatus,
          input.status,
        ),
        metadata: {
          from: input.expectedStatus,
          to: input.status,
          ...(input.note ? { note: input.note.slice(0, 1000) } : {}),
        },
      },
    });
    return true;
  });
  if (!updated)
    return {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Someone changed this content in the meantime. Refresh.",
      },
    };
  // Workflow rules (automation) react to the change; they never undo it.
  if (!input.fromAutomation) {
    const { runStatusRules } = await import("@/server/automation/rule-engine");
    await runStatusRules(prisma, {
      userId: input.userId,
      itemId: item.id,
      projectId: item.projectId,
      title: item.title,
      module: item.module,
      from: input.expectedStatus,
      to: input.status,
    }).catch(() => []);
  }
  return { ok: true, value: { projectId: item.projectId } };
}
