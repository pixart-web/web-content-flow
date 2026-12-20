import "server-only";

import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import { exportKey, RETRY_DELAYS_MS } from "@/server/nulls/nulls-export";
import { mediaPath } from "@/server/video/media-store";

import { listRuns, recordRun } from "./studio-runs";

// Fase 24 with the real Nulls: its local server (127.0.0.1:4420 by default,
// NULLS_URL to change) takes files on POST /api/assets. Nulls does not know
// WCF's keys, so WCF records each export by (asset, revision) and sends it
// once; while Nulls is closed the export waits and retries later.

type Owner = { userId: string; projectId: string };
export type NullsState = {
  key: string;
  assetId: string;
  revision: number;
  title: string;
  status: "pending" | "done";
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  nullsAssetId?: string;
};

export const nullsUrl = () =>
  (process.env.NULLS_URL || "http://127.0.0.1:4420").replace(/\/$/, "");

export async function nullsAvailable(url = nullsUrl()) {
  try {
    const response = await fetch(`${url}/api/status`, {
      signal: AbortSignal.timeout(1500),
    });
    return response.ok
      ? ((await response.json()) as { version?: string })
      : null;
  } catch {
    return null;
  }
}

export async function exportStates(prisma: PrismaClient, owner: Owner) {
  const runs = await listRuns<NullsState>(prisma, {
    ...owner,
    tool: "nulls",
    take: 200,
  });
  const latest = new Map<string, NullsState & { at: Date }>();
  for (const run of runs)
    if (!latest.has(run.metadata.key))
      latest.set(run.metadata.key, { ...run.metadata, at: run.createdAt });
  return [...latest.values()];
}

export async function enqueueExport(
  prisma: PrismaClient,
  owner: Owner,
  assetId: string,
) {
  const asset = await prisma.asset.findFirst({
    where: {
      id: assetId,
      projectId: owner.projectId,
      project: { userId: owner.userId },
    },
    include: { revisions: { orderBy: { revision: "desc" }, take: 1 } },
  });
  if (!asset) return { ok: false as const, message: "File not found." };
  const revision = asset.revisions[0]?.revision ?? 1;
  const key = exportKey({
    documentId: asset.id,
    revision,
    file: "",
    title: "",
  });
  const existing = (await exportStates(prisma, owner)).find(
    (state) => state.key === key,
  );
  if (existing) return { ok: true as const, key, repeated: true };
  await recordRun(prisma, {
    ...owner,
    tool: "nulls",
    subjectId: asset.id,
    summary: `Queued for Nulls: ${asset.name}`,
    metadata: {
      key,
      assetId: asset.id,
      revision,
      title: asset.name,
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
    } satisfies NullsState,
  });
  return { ok: true as const, key, repeated: false };
}

// Sends what is due. `force` ignores the back-off (the "Try now" button).
export async function tickExports(
  prisma: PrismaClient,
  owner: Owner,
  options: { force?: boolean; now?: number } = {},
) {
  const now = options.now ?? Date.now();
  let sent = 0;
  for (const state of await exportStates(prisma, owner)) {
    if (
      state.status !== "pending" ||
      (!options.force && state.nextAttemptAt > now)
    )
      continue;
    const asset = await prisma.asset.findFirst({
      where: { id: state.assetId, projectId: owner.projectId },
    });
    let next: NullsState;
    try {
      if (!asset) throw new Error("The file is gone from Assets.");
      const bytes = await readFile(mediaPath(asset.storagePath));
      const response = await fetch(`${nullsUrl()}/api/assets`, {
        method: "POST",
        headers: {
          "x-filename": encodeURIComponent(asset.fileName),
          "x-source": "wcf",
          "x-wcf-export-key": state.key,
        },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(60_000),
      });
      if (!response.ok) throw new Error(`Nulls answered ${response.status}.`);
      const body = (await response.json().catch(() => ({}))) as { id?: string };
      next = {
        ...state,
        status: "done",
        attempts: state.attempts + 1,
        nextAttemptAt: 0,
        ...(body.id ? { nullsAssetId: body.id } : {}),
      };
      delete next.lastError;
      sent += 1;
    } catch (error) {
      const attempts = state.attempts + 1;
      const message =
        error instanceof Error ? error.message : "Nulls did not answer.";
      next = {
        ...state,
        status: "pending",
        attempts,
        nextAttemptAt:
          now +
          RETRY_DELAYS_MS[Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)]!,
        lastError: /fetch failed|ECONNREFUSED|timeout|aborted/i.test(message)
          ? "Nulls is not running."
          : message,
      };
    }
    // States read back carry their row date; store only the state.
    const clean: NullsState = { ...next };
    delete (clean as Partial<NullsState & { at: Date }>).at;
    await recordRun(prisma, {
      ...owner,
      tool: "nulls",
      subjectId: state.assetId,
      summary: `${clean.status === "done" ? "Sent to Nulls" : "Nulls export waiting"}: ${state.title}`,
      metadata: clean,
    });
  }
  return { sent };
}
