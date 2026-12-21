// Fase 39 (Autonomous Creative Agents): a plan runs step by step against a
// budget (cost units: tokens, renders or euros). Each step reserves its
// estimate first; a step that would pass the limit is not started, and the
// plan stops there with what was done.

export type PlanStep = Readonly<{
  id: string;
  estimate: number;
  run: () => Promise<{ cost: number; output?: unknown }>;
}>;

export type PlanRun = Readonly<{
  status: "completed" | "stopped_at_budget" | "failed";
  spent: number;
  limit: number;
  done: readonly { id: string; cost: number }[];
  skipped: readonly string[];
  error?: string;
}>;

export async function runWithBudget(
  steps: readonly PlanStep[],
  limit: number,
): Promise<PlanRun> {
  let spent = 0;
  const done: { id: string; cost: number }[] = [];
  for (const [index, step] of steps.entries()) {
    if (spent + step.estimate > limit)
      return {
        status: "stopped_at_budget",
        spent,
        limit,
        done,
        skipped: steps.slice(index).map((s) => s.id),
      };
    try {
      const { cost } = await step.run();
      // The real cost counts even when it beat the estimate.
      spent += Math.max(0, cost);
      done.push({ id: step.id, cost });
      if (spent >= limit && index < steps.length - 1)
        return {
          status: "stopped_at_budget",
          spent,
          limit,
          done,
          skipped: steps.slice(index + 1).map((s) => s.id),
        };
    } catch (error) {
      return {
        status: "failed",
        spent,
        limit,
        done,
        skipped: steps.slice(index + 1).map((s) => s.id),
        error: error instanceof Error ? error.message : "Step failed.",
      };
    }
  }
  return { status: "completed", spent, limit, done, skipped: [] };
}
