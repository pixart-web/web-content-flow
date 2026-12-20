import Link from "next/link";
import { notFound } from "next/navigation";

import {
  formatIndicatorLines,
  OBJECTIVE_LABELS,
} from "@/domain/strategy/strategy-plan";
import { saveStrategyPlanAction } from "@/features/strategy/strategy-actions";
import { StrategyPlanEditor } from "@/features/strategy/strategy-forms";
import { WorkflowPanel } from "@/features/workflow/workflow-panel";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { getStrategyPlan } from "@/server/strategy/strategy-plan-service";

export default async function StrategyPlanPage({
  params,
}: {
  params: Promise<{ projectId: string; itemId: string }>;
}) {
  const { projectId, itemId } = await params;
  const { userId } = await requireProjectOwner(projectId);
  const found = await getStrategyPlan(getPrisma(), {
    userId,
    projectId,
    itemId,
  });
  if (!found) notFound();
  const { item, plan } = found;
  return (
    <div className="max-w-3xl space-y-6">
      <nav aria-label="Breadcrumb" className="text-secondary text-sm">
        <Link
          className="text-link underline underline-offset-2"
          href={`/app/projects/${projectId}/strategy`}
        >
          Strategy
        </Link>{" "}
        / {plan.title}
      </nav>
      <header>
        <span className="bg-surface-selected rounded-pill px-3 py-1 text-xs font-semibold">
          {OBJECTIVE_LABELS[plan.objective]}
        </span>
        <h1 className="font-display mt-3 text-3xl font-semibold">
          {plan.title}
        </h1>
      </header>
      <WorkflowPanel item={item} />
      <StrategyPlanEditor
        action={saveStrategyPlanAction.bind(null, projectId, item.id)}
        currentVersionId={item.currentVersion!.id}
        values={{
          title: plan.title,
          audienceSummary: plan.audience.summary,
          segments: plan.audience.segments.join("\n"),
          indicators: formatIndicatorLines(plan.indicators),
          initiatives: plan.initiatives.join("\n"),
          timeline: plan.timeline,
          risks: plan.risks.join("\n"),
        }}
      />
    </div>
  );
}
