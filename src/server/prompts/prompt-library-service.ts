import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { recordAudit } from "@/server/audit/audit-log";

export const OVERRIDE_MAX_CHARS = 1500;

/** The module-wide key for a prompt key, e.g. copy.news_article.generation →
 * copy.* (applies to every Copy prompt). */
export function moduleKeyOf(promptKey: string) {
  return `${promptKey.split(".")[0]}.*`;
}

/** The owner's extra instructions for a prompt: module-wide first, then the
 * specific prompt. Null when there are none. */
export async function promptOverrideFor(
  prisma: PrismaClient,
  projectId: string,
  promptKey: string,
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { userId: true },
  });
  if (!project) return null;
  const baseKey = promptKey.replace(/\.(claims|repair)$/, "");
  const overrides = await prisma.promptOverride.findMany({
    where: {
      userId: project.userId,
      enabled: true,
      promptKey: { in: [moduleKeyOf(baseKey), baseKey] },
    },
  });
  const ordered = [
    overrides.find((o) => o.promptKey === moduleKeyOf(baseKey)),
    overrides.find((o) => o.promptKey === baseKey),
  ].filter((o): o is NonNullable<typeof o> => Boolean(o));
  const text = ordered
    .map((o) => o.instructions.slice(0, OVERRIDE_MAX_CHARS))
    .join("\n");
  return text || null;
}

export function listOverrides(prisma: PrismaClient, userId: string) {
  return prisma.promptOverride.findMany({ where: { userId } });
}

export async function saveOverride(
  prisma: PrismaClient,
  userId: string,
  input: { promptKey: string; instructions: string; enabled: boolean },
) {
  const instructions = input.instructions.trim().slice(0, OVERRIDE_MAX_CHARS);
  if (
    !/^[a-z_]+\.(\*|[a-z0-9_]+\.(generation|transform))$/.test(input.promptKey)
  )
    return false;
  if (!instructions) {
    await prisma.promptOverride.deleteMany({
      where: { userId, promptKey: input.promptKey },
    });
  } else {
    await prisma.promptOverride.upsert({
      where: { userId_promptKey: { userId, promptKey: input.promptKey } },
      update: { instructions, enabled: input.enabled },
      create: {
        userId,
        promptKey: input.promptKey,
        instructions,
        enabled: input.enabled,
      },
    });
  }
  await recordAudit(prisma, {
    userId,
    kind: "settings.prompt_override",
    summary: `${instructions ? "Prompt instructions saved" : "Prompt instructions removed"}: ${input.promptKey}`,
    metadata: { promptKey: input.promptKey, enabled: input.enabled },
  });
  return true;
}
