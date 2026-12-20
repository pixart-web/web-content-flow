import "server-only";

import { readFile } from "node:fs/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { saveAsset } from "@/server/assets/asset-service";

// Studio pages (fases 18 a 40) keep what they made as ActivityEvent rows
// (kind "studio.<tool>", the details in metadata) and their files as
// project assets, so nothing here needs a migration.

export const studioKind = (tool: string) => `studio.${tool}`;

export async function recordRun(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    tool: string;
    summary: string;
    metadata: unknown;
    subjectId?: string | null;
  },
) {
  return prisma.activityEvent.create({
    data: {
      projectId: input.projectId,
      actorUserId: input.userId,
      kind: studioKind(input.tool),
      subjectType: input.subjectId ? "Asset" : "Studio",
      subjectId: input.subjectId ?? null,
      summary: input.summary.slice(0, 300),
      metadata: input.metadata as Prisma.InputJsonValue,
    },
  });
}

export async function listRuns<T = Record<string, unknown>>(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; tool: string; take?: number },
) {
  const rows = await prisma.activityEvent.findMany({
    where: {
      projectId: input.projectId,
      project: { userId: input.userId },
      kind: studioKind(input.tool),
    },
    orderBy: { createdAt: "desc" },
    take: input.take ?? 20,
  });
  return rows.map((row) => ({
    id: row.id,
    createdAt: row.createdAt,
    summary: row.summary,
    subjectId: row.subjectId,
    metadata: (row.metadata ?? {}) as T,
  }));
}

export async function findRun<T = Record<string, unknown>>(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; tool: string; runId: string },
) {
  const row = await prisma.activityEvent.findFirst({
    where: {
      id: input.runId,
      projectId: input.projectId,
      project: { userId: input.userId },
      kind: studioKind(input.tool),
    },
  });
  return row
    ? {
        id: row.id,
        createdAt: row.createdAt,
        summary: row.summary,
        subjectId: row.subjectId,
        metadata: (row.metadata ?? {}) as T,
      }
    : null;
}

// A scratch folder for one render, always removed.
export async function withScratch<T>(work: (dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), "wcf-studio-"));
  try {
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function saveFileAsAsset(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    file: string;
    fileName: string;
    kind?: string;
    role?: string;
  },
) {
  const bytes = new Uint8Array(await readFile(input.file));
  return saveAsset(prisma, {
    userId: input.userId,
    projectId: input.projectId,
    fileName: input.fileName,
    bytes,
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.role ? { role: input.role } : {}),
  });
}

export async function ownedAssets(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; mimePrefix: string },
) {
  return prisma.asset.findMany({
    where: {
      projectId: input.projectId,
      project: { userId: input.userId },
      mimeType: { startsWith: input.mimePrefix },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      name: true,
      fileName: true,
      mimeType: true,
      storagePath: true,
      kind: true,
      role: true,
    },
  });
}
