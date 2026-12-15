import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { MemoryInputSchema, memoryLines } from "@/domain/memory/memory";

export async function addMemory(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    kind: string;
    text: string;
    source: "MANUAL" | "APPROVAL" | "EDIT";
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = MemoryInputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the note.",
    };
  const project = await prisma.project.count({
    where: { id: input.projectId, userId: input.userId },
  });
  if (!project) return { ok: false, error: "Project not found." };
  const duplicate = await prisma.projectMemory.findFirst({
    where: { projectId: input.projectId, text: parsed.data.text },
  });
  if (duplicate) return { ok: true };
  await prisma.projectMemory.create({
    data: {
      projectId: input.projectId,
      kind: parsed.data.kind,
      text: parsed.data.text,
      source: input.source,
    },
  });
  return { ok: true };
}

export function listMemories(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
) {
  return prisma.projectMemory.findMany({
    where: { projectId, project: { userId } },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
  });
}

export async function updateMemory(
  prisma: PrismaClient,
  userId: string,
  id: string,
  change: { pinned?: boolean; remove?: boolean },
) {
  const memory = await prisma.projectMemory.findFirst({
    where: { id, project: { userId } },
  });
  if (!memory) return false;
  if (change.remove) await prisma.projectMemory.delete({ where: { id } });
  else if (change.pinned !== undefined)
    await prisma.projectMemory.update({
      where: { id },
      data: { pinned: change.pinned },
    });
  return true;
}

/** Lines for the generation context of a project (empty when none). */
export async function projectMemoryContext(
  prisma: PrismaClient,
  projectId: string,
) {
  const memories = await prisma.projectMemory.findMany({
    where: { projectId },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 40,
  });
  return memoryLines(memories);
}

/** Suggestions from the owner's manual edits in this project (latest 40). */
export async function suggestFromEdits(
  prisma: PrismaClient,
  userId: string,
  projectId: string,
) {
  const { getContentTypeDefinition } =
    await import("@/domain/content/content-registry");
  const { removedWordSuggestions } = await import("@/domain/memory/memory");
  const edits = await prisma.contentItemVersion.findMany({
    where: {
      source: "MANUAL_EDIT",
      contentItem: { projectId, project: { userId } },
    },
    orderBy: { createdAt: "desc" },
    take: 40,
    include: {
      contentItem: { select: { module: true, type: true, id: true } },
    },
  });
  const pairs: { generated: string; edited: string }[] = [];
  for (const edit of edits) {
    const previous = await prisma.contentItemVersion.findFirst({
      where: {
        contentItemId: edit.contentItemId,
        versionNumber: { lt: edit.versionNumber },
        source: { in: ["GENERATED", "REGENERATED"] },
      },
      orderBy: { versionNumber: "desc" },
    });
    const definition = getContentTypeDefinition(
      edit.contentItem.module,
      edit.contentItem.type,
    );
    if (!previous || !definition) continue;
    const before = definition.snapshotSchema.safeParse(previous.snapshot);
    const after = definition.snapshotSchema.safeParse(edit.snapshot);
    if (before.success && after.success)
      pairs.push({
        generated: definition.copyFormatter(before.data as never),
        edited: definition.copyFormatter(after.data as never),
      });
  }
  const existing = new Set(
    (
      await prisma.projectMemory.findMany({
        where: { projectId },
        select: { text: true },
      })
    ).map((m) => m.text.toLocaleLowerCase()),
  );
  return removedWordSuggestions(pairs).filter(
    (s) => !existing.has(`avoid the word "${s.word}".`),
  );
}
