"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { verticalRun } from "@/server/studios/vertical-studio";

export async function verticalAction(projectId: string, formData: FormData) {
  const user = await requireUser(
    `/app/projects/${projectId}/studios/vertical-video`,
  );
  let message = "Rendered. The checks are below.";
  try {
    const result = await verticalRun(
      getPrisma(),
      { userId: user.id, projectId },
      {
        cuesText: String(formData.get("cues") ?? ""),
        ...(formData.get("background")
          ? { backgroundId: String(formData.get("background")) }
          : {}),
      },
    );
    if (!result.ok) message = result.message;
  } catch (error) {
    message =
      error instanceof Error
        ? error.message.split("\n")[0]!
        : "The render failed.";
  }
  redirect(
    `/app/projects/${projectId}/studios/vertical-video?message=${encodeURIComponent(message)}`,
  );
}
