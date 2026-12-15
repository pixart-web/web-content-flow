import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { ClientInputSchema } from "@/domain/clients/clients";
import type { Result } from "@/lib/result/result";
import { recordAudit } from "@/server/audit/audit-log";

type ClientError = {
  code: "VALIDATION" | "DUPLICATE" | "NOT_FOUND";
  message: string;
};

export function listClients(prisma: PrismaClient, userId: string) {
  return prisma.client.findMany({
    where: { userId },
    orderBy: { name: "asc" },
    include: {
      projects: {
        select: {
          id: true,
          name: true,
          brandName: true,
          status: true,
          websiteUrl: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });
}

export function getClient(prisma: PrismaClient, userId: string, id: string) {
  return prisma.client.findFirst({
    where: { id, userId },
    include: {
      projects: {
        select: {
          id: true,
          name: true,
          brandName: true,
          status: true,
          websiteUrl: true,
          updatedAt: true,
          _count: { select: { contentItems: true } },
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });
}

export async function saveClient(
  prisma: PrismaClient,
  userId: string,
  input: unknown,
  id?: string,
): Promise<Result<{ id: string }, ClientError>> {
  const parsed = ClientInputSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: parsed.error.issues[0]?.message ?? "Check the client.",
      },
    };
  const data = {
    name: parsed.data.name,
    website: parsed.data.website ?? null,
    notes: parsed.data.notes ?? null,
  };
  const clash = await prisma.client.findFirst({
    where: { userId, name: data.name, ...(id ? { NOT: { id } } : {}) },
  });
  if (clash)
    return {
      ok: false,
      error: { code: "DUPLICATE", message: "A client with this name exists." },
    };
  if (id) {
    const updated = await prisma.client.updateMany({
      where: { id, userId },
      data,
    });
    if (!updated.count)
      return {
        ok: false,
        error: { code: "NOT_FOUND", message: "This client no longer exists." },
      };
    await recordAudit(prisma, {
      userId,
      kind: "client.updated",
      summary: `Client updated: ${data.name}`,
      metadata: { clientId: id },
    });
    return { ok: true, value: { id } };
  }
  const created = await prisma.client.create({ data: { ...data, userId } });
  await recordAudit(prisma, {
    userId,
    kind: "client.created",
    summary: `Client created: ${data.name}`,
    metadata: { clientId: created.id },
  });
  return { ok: true, value: { id: created.id } };
}

/** Removes the client; its projects stay, without a client. */
export async function deleteClient(
  prisma: PrismaClient,
  userId: string,
  id: string,
) {
  const client = await prisma.client.findFirst({ where: { id, userId } });
  if (!client) return false;
  await prisma.client.delete({ where: { id } });
  await recordAudit(prisma, {
    userId,
    kind: "client.deleted",
    summary: `Client removed: ${client.name}`,
    metadata: { clientId: id },
  });
  return true;
}

/** Puts a project under a client (or none) and records its website. */
export async function assignProject(
  prisma: PrismaClient,
  userId: string,
  input: {
    projectId: string;
    clientId: string | null;
    websiteUrl?: string | null;
  },
) {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId },
  });
  if (!project) return false;
  if (input.clientId) {
    const owned = await prisma.client.count({
      where: { id: input.clientId, userId },
    });
    if (!owned) return false;
  }
  await prisma.project.update({
    where: { id: project.id },
    data: {
      clientId: input.clientId,
      ...(input.websiteUrl === undefined
        ? {}
        : { websiteUrl: input.websiteUrl }),
    },
  });
  return true;
}
