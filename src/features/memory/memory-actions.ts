"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { addMemory, updateMemory } from "@/server/memory/memory-service";

export async function changeMemoryAction(input: {
  projectId: string;
  memoryId: string;
  pinned?: boolean;
  remove?: boolean;
}) {
  const user = await requireUser(`/app/projects/${input.projectId}/memory`);
  await updateMemory(getPrisma(), user.id, input.memoryId, {
    ...(input.pinned === undefined ? {} : { pinned: input.pinned }),
    ...(input.remove ? { remove: true } : {}),
  });
  revalidatePath(`/app/projects/${input.projectId}/memory`);
}

export async function acceptSuggestionAction(input: {
  projectId: string;
  word: string;
}) {
  const user = await requireUser(`/app/projects/${input.projectId}/memory`);
  await addMemory(getPrisma(), {
    userId: user.id,
    projectId: input.projectId,
    kind: "AVOID",
    text: `Avoid the word "${input.word}".`,
    source: "EDIT",
  });
  revalidatePath(`/app/projects/${input.projectId}/memory`);
}
