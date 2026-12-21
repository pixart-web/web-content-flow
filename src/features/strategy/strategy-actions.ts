"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import {
  parseIndicatorLines,
  parseLines,
  strategyObjectives,
} from "@/domain/strategy/strategy-plan";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  createStrategyPlan,
  getStrategyPlan,
  saveStrategyPlan,
} from "@/server/strategy/strategy-plan-service";

export type StrategyFormState = { error?: string; saved?: number } | null;

export async function createStrategyPlanAction(
  projectId: string,
  _state: StrategyFormState,
  formData: FormData,
): Promise<StrategyFormState> {
  const user = await requireUser(`/app/projects/${projectId}/strategy`);
  const objective = strategyObjectives.find(
    (value) => value === formData.get("objective"),
  );
  if (!objective) return { error: "Choose an objective." };
  const result = await createStrategyPlan(getPrisma(), {
    userId: user.id,
    projectId,
    objective,
  });
  if (!result.ok) return { error: result.error.message };
  revalidatePath(`/app/projects/${projectId}`, "layout");
  redirect(`/app/projects/${projectId}/strategy/${result.value.itemId}`);
}

export async function saveStrategyPlanAction(
  projectId: string,
  itemId: string,
  _state: StrategyFormState,
  formData: FormData,
): Promise<StrategyFormState> {
  const user = await requireUser(`/app/projects/${projectId}/strategy`);
  const current = await getStrategyPlan(getPrisma(), {
    userId: user.id,
    projectId,
    itemId,
  });
  if (!current) return { error: "This plan no longer exists." };
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const result = await saveStrategyPlan(getPrisma(), {
    userId: user.id,
    projectId,
    itemId,
    expectedCurrentVersionId: text("expectedCurrentVersionId"),
    snapshot: {
      ...current.plan,
      title: text("title"),
      audience: {
        summary: text("audienceSummary"),
        segments: parseLines(text("segments"), 10),
      },
      indicators: parseIndicatorLines(text("indicators")),
      initiatives: parseLines(text("initiatives"), 15),
      timeline: text("timeline"),
      risks: parseLines(text("risks"), 10),
    },
  });
  if (!result.ok) return { error: result.error.message };
  revalidatePath(`/app/projects/${projectId}`, "layout");
  return { saved: result.value.versionNumber };
}
