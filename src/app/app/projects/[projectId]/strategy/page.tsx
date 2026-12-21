import Link from "next/link";

import {
  approvalBlockers,
  OBJECTIVE_LABELS,
  StrategyPlanSnapshotSchema,
} from "@/domain/strategy/strategy-plan";
import { WORKFLOW_LABELS } from "@/domain/workflow/content-workflow";
import { createStrategyPlanAction } from "@/features/strategy/strategy-actions";
import { NewStrategyPlanForm } from "@/features/strategy/strategy-forms";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";
import { listStrategyPlans } from "@/server/strategy/strategy-plan-service";

// Fase 07: one strategy plan per business objective.
export default async function StrategyPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project, userId } = await requireProjectOwner(projectId);
  const plans = await listStrategyPlans(getPrisma(), { userId, projectId });
  return (
    <div className="max-w-4xl">
      <header>
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">Strategy</h1>
        <p className="text-secondary mt-3 max-w-prose">
          One plan per business objective. A plan can only be approved when it
          says who it is for and how success is measured.
        </p>
      </header>
      <NewStrategyPlanForm
        action={createStrategyPlanAction.bind(null, projectId)}
      />
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Plans</h2>
        {plans.length === 0 ? (
          <p className="text-secondary mt-3 text-sm">No plans yet.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {plans.map((plan) => {
              const snapshot = StrategyPlanSnapshotSchema.safeParse(
                plan.currentVersion?.snapshot,
              );
              const missing = approvalBlockers(
                "COPY",
                "STRATEGY_PLAN",
                plan.currentVersion?.snapshot ?? null,
              );
              return (
                <li
                  className="border-default bg-surface rounded-card border p-4"
                  key={plan.id}
                >
                  <Link
                    className="text-link font-semibold underline underline-offset-2"
                    href={`/app/projects/${projectId}/strategy/${plan.id}`}
                  >
                    {plan.title}
                  </Link>
                  <p className="text-secondary text-sm">
                    {snapshot.success
                      ? OBJECTIVE_LABELS[snapshot.data.objective]
                      : "Plan"}{" "}
                    · {WORKFLOW_LABELS[plan.status]}
                    {missing.length > 0 ? " · Not ready to approve" : ""}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
