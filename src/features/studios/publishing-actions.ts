"use server";

import { redirect } from "next/navigation";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { recordRun } from "@/server/studios/studio-runs";
import {
  revertWordPressPublication,
  verifyWordPressMetadata,
} from "@/server/wordpress/wordpress-verify-service";

const back = (projectId: string, message: string) =>
  redirect(
    `/app/projects/${projectId}/studios/publishing?message=${encodeURIComponent(message)}`,
  );
const failed = (error: unknown) =>
  error instanceof Error ? error.message : "WordPress did not answer.";

export async function verifyPublicationAction(
  projectId: string,
  itemId: string,
) {
  const user = await requireUser(
    `/app/projects/${projectId}/studios/publishing`,
  );
  let message: string;
  try {
    const result = await verifyWordPressMetadata(getPrisma(), {
      userId: user.id,
      itemId,
    });
    if (!result.ok) message = result.message;
    else {
      await recordRun(getPrisma(), {
        userId: user.id,
        projectId,
        tool: "wp-verify",
        summary: result.matches
          ? "WordPress shows what was sent"
          : "WordPress differs from what was sent",
        metadata: {
          itemId,
          link: result.link,
          checks: result.checks,
          matches: result.matches,
        },
      });
      message = result.matches
        ? "Checked: WordPress shows what was sent."
        : "Checked: WordPress differs. See the details below.";
    }
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}

export async function revertPublicationAction(
  projectId: string,
  itemId: string,
) {
  const user = await requireUser(
    `/app/projects/${projectId}/studios/publishing`,
  );
  let message: string;
  try {
    const result = await revertWordPressPublication(getPrisma(), {
      userId: user.id,
      itemId,
    });
    message = result.ok
      ? `Version ${result.restoredVersion} is back on the same post (${result.link}).`
      : result.message;
  } catch (error) {
    message = failed(error);
  }
  back(projectId, message);
}
