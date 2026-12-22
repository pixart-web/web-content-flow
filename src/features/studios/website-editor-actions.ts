"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  restoreSite,
  type SaveInput,
  type SaveOutcome,
  saveSite,
  startSite,
} from "@/server/studios/website-editor-studio";

const page = (projectId: string, message: string) =>
  `/app/projects/${projectId}/studios/website-editor?${new URLSearchParams({ message })}`;

export async function startSiteAction(projectId: string) {
  const user = await requireUser(page(projectId, ""));
  const result = await startSite(getPrisma(), { userId: user.id, projectId });
  redirect(
    page(
      projectId,
      result.ok
        ? "Site started from the site plan and brand kit."
        : result.message,
    ),
  );
}

// Called by the editor itself, which keeps its state: it returns the new
// revisions instead of redirecting.
export async function saveSiteAction(
  projectId: string,
  input: SaveInput,
): Promise<SaveOutcome> {
  const user = await requireUser(page(projectId, ""));
  return saveSite(getPrisma(), { userId: user.id, projectId }, input);
}

export async function restoreSiteAction(projectId: string, formData: FormData) {
  const user = await requireUser(page(projectId, ""));
  const revision = Number(formData.get("revision"));
  if (!Number.isInteger(revision) || revision < 1)
    redirect(page(projectId, "Choose a revision."));
  const result = await restoreSite(
    getPrisma(),
    { userId: user.id, projectId },
    { revision },
  );
  redirect(
    page(
      projectId,
      result.ok
        ? `Revision ${revision} restored as revision ${result.revision}.`
        : result.message,
    ),
  );
}
