import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";

/** Account-level audit trail: sign-ins and settings changes. Never stores
 * secrets; metadata holds names and identifiers only. */
export async function recordAudit(
  prisma: PrismaClient,
  input: {
    userId: string;
    kind: string;
    summary: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        kind: input.kind,
        summary: input.summary.slice(0, 300),
        ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
      },
    });
  } catch {
    // The audit trail must never block the action it records.
  }
}

export function listAudit(prisma: PrismaClient, userId: string, take = 100) {
  return prisma.auditLog.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
  });
}
