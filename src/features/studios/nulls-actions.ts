"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { enqueueExport, tickExports } from "@/server/studios/nulls-studio";

const back = (projectId: string, message: string) =>
  redirect(
    `/app/projects/${projectId}/studios/nulls?message=${encodeURIComponent(message)}`,
  );

export async function sendToNullsAction(projectId: string, formData: FormData) {
  const user = await requireUser(`/app/projects/${projectId}/studios/nulls`);
  const owner = { userId: user.id, projectId };
  const queued = await enqueueExport(
    getPrisma(),
    owner,
    String(formData.get("assetId") ?? ""),
  );
  if (!queued.ok) back(projectId, queued.message);
  const { sent } = await tickExports(getPrisma(), owner);
  back(
    projectId,
    queued.ok && queued.repeated
      ? "This version was already exported; nothing was sent again."
      : sent
        ? "Sent to Nulls."
        : "Queued. Nulls is not answering, so it will be tried again.",
  );
}

export async function retryNullsAction(projectId: string) {
  const user = await requireUser(`/app/projects/${projectId}/studios/nulls`);
  const { sent } = await tickExports(
    getPrisma(),
    { userId: user.id, projectId },
    { force: true },
  );
  back(
    projectId,
    sent
      ? `Sent ${sent} export(s) to Nulls.`
      : "Nothing was sent: either nothing is waiting or Nulls is still not answering.",
  );
}
