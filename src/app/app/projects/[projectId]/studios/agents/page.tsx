import { type PlanStep, runWithBudget } from "@/domain/agents/budget";
import {
  Check,
  field,
  Panel,
  primaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";

const SAMPLE = `Brief summary | 10 | 10
Social copy | 30 | 28
Three images | 50 | 50
Video shot | 200 | 200`;

export default async function AgentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project } = await requireProjectOwner(projectId);
  const planText = typeof query.plan === "string" ? query.plan : SAMPLE;
  const limit = Math.max(
    0,
    Number(typeof query.budget === "string" ? query.budget : 100) || 0,
  );
  const steps: PlanStep[] = planText
    .split(/\r?\n/)
    .map((line) => line.split("|").map((p) => p.trim()))
    .filter((p) => p[0] && Number.isFinite(Number(p[1])))
    .slice(0, 20)
    .map(([id, estimate, cost]) => ({
      id: id!,
      estimate: Number(estimate),
      run: async () => ({
        cost:
          Number.isFinite(Number(cost)) && cost !== ""
            ? Number(cost)
            : Number(estimate),
      }),
    }));
  const run =
    query.plan !== undefined ? await runWithBudget(steps, limit) : null;
  return (
    <div className="max-w-4xl">
      <StudioHeader
        phases="39"
        projectId={projectId}
        projectName={project.name}
        title="Agent budget"
      >
        A plan runs step by step against a budget (any unit: tokens, renders,
        euros). Each step reserves its estimate before it starts; a step that
        would pass the limit is not started, and the plan also stops once the
        real cost reaches it. The steps here are simulated with the costs you
        type.
      </StudioHeader>
      <form className="mt-6 grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold sm:col-span-2">
          Plan: step | estimate | real cost
          <textarea
            className={`${field} font-mono text-xs`}
            defaultValue={planText}
            name="plan"
            rows={6}
          />
        </label>
        <div className="grid content-start gap-3">
          <label className="text-sm font-semibold">
            Budget
            <input
              className={field}
              defaultValue={limit}
              name="budget"
              type="number"
            />
          </label>
          <button className={primaryButton}>Run the plan</button>
        </div>
      </form>
      {run ? (
        <Panel
          title={
            run.status === "completed"
              ? "Completed"
              : run.status === "failed"
                ? "Stopped by a failure"
                : "Stopped at the budget"
          }
        >
          <p className="text-sm">
            Spent {run.spent} of {run.limit}
          </p>
          <ol className="mt-3 space-y-1">
            {run.done.map((step) => (
              <Check key={step.id} ok>
                {step.id}: cost {step.cost}
              </Check>
            ))}
            {run.skipped.map((id) => (
              <Check key={id} ok={false}>
                {id}: not started
              </Check>
            ))}
          </ol>
          <ul className="mt-3">
            <Check ok={run.spent <= run.limit}>
              {run.spent <= run.limit
                ? "Never went over the budget."
                : "A step cost more than its estimate and passed the budget; the plan stopped right after it."}
            </Check>
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
