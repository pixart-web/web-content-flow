import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  matchingRules,
  RULE_ACTIONS,
  type RuleAction,
  type StatusEvent,
} from "@/domain/automation/automation";
import { notify } from "@/server/notifications/notification-service";

export type RuleRun = { ruleId: string; ok: boolean; message: string };

/** Runs the project's workflow rules for a status change. A failing rule
 * never undoes the status change; its result is recorded as activity. */
export async function runStatusRules(
  prisma: PrismaClient,
  input: {
    userId: string;
    itemId: string;
    projectId: string;
    title: string;
  } & StatusEvent,
): Promise<RuleRun[]> {
  const rules = await prisma.workflowRule.findMany({
    where: {
      projectId: input.projectId,
      trigger: "STATUS_CHANGED",
      enabled: true,
    },
    orderBy: { createdAt: "asc" },
  });
  const matched = matchingRules(rules, input);
  const runs: RuleRun[] = [];
  const itemHref = `/app/projects/${input.projectId}/content/${input.module.toLocaleLowerCase()}/${input.itemId}`;
  for (const rule of matched) {
    let run: Omit<RuleRun, "ruleId">;
    try {
      run = await runAction(prisma, rule.action as RuleAction, {
        ...input,
        itemHref,
        config: rule.parsedConfig,
        ruleName: rule.name,
      });
    } catch {
      run = { ok: false, message: "The rule could not run." };
    }
    runs.push({ ...run, ruleId: rule.id });
    await prisma.activityEvent.create({
      data: {
        projectId: input.projectId,
        actorUserId: input.userId,
        kind: "automation.rule",
        subjectType: "ContentItem",
        subjectId: input.itemId,
        summary:
          `${rule.name}: ${run.ok ? "done" : "failed"} — ${run.message}`.slice(
            0,
            500,
          ),
        metadata: { ruleId: rule.id, action: rule.action, ok: run.ok },
      },
    });
    if (!run.ok)
      await notify(prisma, {
        userId: input.userId,
        projectId: input.projectId,
        kind: "automation.failed",
        title: `Rule "${rule.name}" failed`,
        body: run.message,
        href: itemHref,
      });
  }
  return runs;
}

async function runAction(
  prisma: PrismaClient,
  action: RuleAction,
  input: {
    userId: string;
    itemId: string;
    projectId: string;
    title: string;
    itemHref: string;
    ruleName: string;
    config: {
      toStatus: string;
      message?: string | undefined;
      days?: number | undefined;
      target?: string | undefined;
    };
  } & StatusEvent,
): Promise<Omit<RuleRun, "ruleId">> {
  switch (action) {
    case "NOTIFY":
      await notify(prisma, {
        userId: input.userId,
        projectId: input.projectId,
        kind: "automation.rule",
        title:
          input.config.message ||
          `${input.title} moved to ${input.to.toLowerCase()}`,
        body: `Rule: ${input.ruleName}`,
        href: input.itemHref,
      });
      return { ok: true, message: "Notification sent." };
    case "SET_DUE_DATE": {
      const due = new Date();
      due.setUTCHours(17, 0, 0, 0);
      due.setUTCDate(due.getUTCDate() + (input.config.days ?? 0));
      await prisma.contentItem.updateMany({
        where: { id: input.itemId, projectId: input.projectId },
        data: { dueDate: due },
      });
      return { ok: true, message: `Due ${due.toISOString().slice(0, 10)}.` };
    }
    case "WORDPRESS_DRAFT": {
      const { publishToWordPress } =
        await import("@/server/wordpress/wordpress-publish-service");
      const result = await publishToWordPress(prisma, {
        userId: input.userId,
        itemId: input.itemId,
        request: { postType: "post", mode: "draft" },
      });
      return result.ok
        ? { ok: true, message: "Sent to WordPress as a draft." }
        : { ok: false, message: result.error.message };
    }
    case "REPURPOSE": {
      const { repurposeContent } =
        await import("@/server/services/repurpose-service");
      const result = await repurposeContent(prisma, {
        userId: input.userId,
        itemId: input.itemId,
        request: { target: input.config.target, platforms: [] },
      });
      return result.ok
        ? {
            ok: true,
            message: `Queued ${result.value.jobIds.length} new item(s).`,
          }
        : { ok: false, message: result.error.message };
    }
    default:
      return {
        ok: false,
        message: `Unknown action ${RULE_ACTIONS[action] ?? action}.`,
      };
  }
}
