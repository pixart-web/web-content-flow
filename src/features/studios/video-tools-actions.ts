"use server";

import { redirect } from "next/navigation";

import type { TitleCardFormat } from "@/domain/video-tools/title-card";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import {
  breakdownRun,
  deliveryRun,
  shortsRun,
  titleCardRun,
} from "@/server/studios/video-tools-studio";

type Result = { ok: true } | { ok: false; message: string };

async function act(
  projectId: string,
  done: string,
  work: (owner: { userId: string; projectId: string }) => Promise<Result>,
) {
  const path = `/app/projects/${projectId}/studios/video-tools`;
  const user = await requireUser(path);
  let message = done;
  try {
    const result = await work({ userId: user.id, projectId });
    if (!result.ok) message = result.message;
  } catch (error) {
    message =
      error instanceof Error
        ? error.message.split("\n")[0]!
        : "The tool failed.";
  }
  redirect(`${path}?message=${encodeURIComponent(message)}`);
}

const text = (formData: FormData, name: string) =>
  String(formData.get(name) ?? "");

export async function titleCardAction(projectId: string, formData: FormData) {
  await act(projectId, "Title card rendered. It is below.", (owner) =>
    titleCardRun(getPrisma(), owner, {
      title: text(formData, "title"),
      subtitle: text(formData, "subtitle"),
      format: text(formData, "format") as TitleCardFormat,
      seconds: Number(text(formData, "seconds")),
    }),
  );
}

export async function shortsAction(projectId: string, formData: FormData) {
  await act(projectId, "Clips made. They are below.", (owner) =>
    shortsRun(getPrisma(), owner, { videoId: text(formData, "video") }),
  );
}

export async function breakdownAction(projectId: string, formData: FormData) {
  await act(projectId, "Breakdown done. It is below.", (owner) =>
    breakdownRun(getPrisma(), owner, { videoId: text(formData, "video") }),
  );
}

export async function deliveryAction(projectId: string, formData: FormData) {
  await act(projectId, "Checked. The results are below.", (owner) =>
    deliveryRun(getPrisma(), owner, {
      videoId: text(formData, "video"),
      platform: text(formData, "platform"),
    }),
  );
}
