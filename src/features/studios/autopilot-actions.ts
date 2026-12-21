"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { createSchedule, trigger } from "@/server/studios/autopilot-studio";

const back = (projectId: string, message: string) =>
  redirect(
    `/app/projects/${projectId}/studios/autopilot?message=${encodeURIComponent(message)}`,
  );

export async function scheduleAction(projectId: string, formData: FormData) {
  const user = await requireUser(
    `/app/projects/${projectId}/studios/autopilot`,
  );
  const itemIds = formData.getAll("item").map(String).slice(0, 20);
  const startAt = new Date(String(formData.get("start") ?? ""));
  if (!itemIds.length || Number.isNaN(startAt.getTime()))
    back(projectId, "Pick approved content and a start time.");
  const result = await createSchedule(
    getPrisma(),
    { userId: user.id, projectId },
    {
      title:
        String(formData.get("title") ?? "")
          .trim()
          .slice(0, 80) || "Campaign",
      itemIds,
      startAt,
      everyHours: Math.min(
        168,
        Math.max(0, Number(formData.get("every") ?? 24) || 0),
      ),
    },
  );
  back(projectId, result.ok ? "Scheduled." : result.message);
}

export async function triggerAction(projectId: string, formData: FormData) {
  const user = await requireUser(
    `/app/projects/${projectId}/studios/autopilot`,
  );
  const at = formData.get("at")
    ? new Date(String(formData.get("at")))
    : new Date();
  const copies = Math.min(5, Math.max(1, Number(formData.get("copies") ?? 1)));
  const { sent } = await trigger(
    getPrisma(),
    { userId: user.id, projectId },
    Number.isNaN(at.getTime()) ? new Date() : at,
    copies,
  );
  back(
    projectId,
    `${copies > 1 ? `${copies} triggers at the same moment` : "Trigger"}: ${sent} publication(s) sent${sent === 0 ? " (nothing due, or already published)" : ""}.`,
  );
}
