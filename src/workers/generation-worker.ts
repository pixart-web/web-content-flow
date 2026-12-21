import { randomUUID } from "node:crypto";

import type { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv } from "@/lib/env/server";
import { runWithGenerationSignal } from "@/server/ai/generation-signal";

import { handleBrandProfileJob } from "./handlers/brand-profile-handler";
import { handleContentItemJob } from "./handlers/content-item-handler";
import { handleContentTransformJob } from "./handlers/transformation-handler";
import { handleWebsiteJob } from "./handlers/website-handler";
import { handleSocialJob } from "./handlers/social-handler";
import { handleAdsJob } from "./handlers/ads-handler";
import { handleVideoJob } from "./handlers/video-handler";
import { handleCopyJob } from "./handlers/copy-handler";
import { handleCalendarJob } from "./handlers/calendar-handler";
import {
  cancelRequested,
  createLeaseFencedPrisma,
  JobCancelledError,
  LeaseLostError,
  leaseDurationMs,
  releaseJobLease,
  startLeaseHeartbeat,
  type JobLease,
} from "./job-lease";

type LeaseRow = {
  id: string;
  projectId: string;
  request: unknown;
  leaseToken: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: Date | null;
  module:
    | "BRAND_PROFILE"
    | "COPY"
    | "WEBSITE"
    | "SOCIAL"
    | "ADS"
    | "VIDEO"
    | "CALENDAR";
};

// How often a running job checks whether someone cancelled it.
export const CANCEL_POLL_MS = 2_000;

export async function reconcileExpiredLeases(prisma: PrismaClient) {
  const now = new Date();
  // A worker that died after a cancel was asked: the job ends here instead
  // of running again.
  await prisma.generationJob.updateMany({
    where: {
      status: { in: ["RUNNING", "VALIDATING", "SAVING"] },
      leaseExpiresAt: { lt: now },
      cancelRequestedAt: { not: null },
    },
    data: {
      status: "CANCELLED",
      safeErrorCode: "CANCELLED",
      completedAt: now,
      leaseToken: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastLeaseHeartbeatAt: null,
    },
  });
  return prisma.generationJob.updateMany({
    where: {
      status: { in: ["RUNNING", "VALIDATING", "SAVING"] },
      leaseExpiresAt: { lt: now },
      cancelRequestedAt: null,
    },
    data: {
      status: "QUEUED",
      leaseToken: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastLeaseHeartbeatAt: null,
      availableAt: new Date(),
    },
  });
}

export async function leaseNextJob(
  prisma: PrismaClient,
  workerId = `worker-${process.pid}`,
): Promise<LeaseRow | null> {
  const env = getServerEnv();
  const maximumActiveProjectJobs = env.AI_MAX_ACTIVE_PROJECT_JOBS;
  // B-07: caps in-flight real-provider work across all workers. The runtime
  // is chosen when the executor routes the job (after leasing), so with one
  // real runtime this is the per-runtime cap; a per-runtime split needs
  // routing at enqueue time once a second real runtime exists.
  const maximumConcurrentRealJobs = env.AI_MAX_CONCURRENT_REQUESTS;
  const leaseToken = randomUUID();
  const durationMs = leaseDurationMs(env);
  const rows = await prisma.$queryRaw<LeaseRow[]>`
    WITH candidate AS (
      SELECT id
      FROM "GenerationJob"
      WHERE status = 'QUEUED'
        AND "cancelRequestedAt" IS NULL
        AND "availableAt" <= NOW()
        AND attempt < "maxAttempts"
        AND (
          mode = 'MOCK'
          OR (
            (
              SELECT COUNT(*)
              FROM "GenerationJob" active
              WHERE active."projectId" = "GenerationJob"."projectId"
                AND active.mode = 'REAL'
                AND active.status IN ('RUNNING', 'VALIDATING', 'SAVING')
            ) < ${maximumActiveProjectJobs}
            AND (
              SELECT COUNT(*)
              FROM "GenerationJob" active
              WHERE active.mode = 'REAL'
                AND active.status IN ('RUNNING', 'VALIDATING', 'SAVING')
            ) < ${maximumConcurrentRealJobs}
          )
        )
      ORDER BY "availableAt" ASC, "createdAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE "GenerationJob" AS job
    SET status = 'RUNNING',
        "leaseToken" = ${leaseToken},
        "leaseOwner" = ${workerId},
        "leaseExpiresAt" = NOW() + (${durationMs} * INTERVAL '1 millisecond'),
        "lastLeaseHeartbeatAt" = NOW(),
        attempt = attempt + 1,
        "startedAt" = COALESCE("startedAt", NOW()),
        "updatedAt" = NOW()
    FROM candidate
    WHERE job.id = candidate.id
    RETURNING job.id, job."projectId", job.request, job."leaseToken",
      job."leaseOwner", job."leaseExpiresAt", job.module
  `;
  return rows[0] ?? null;
}

export async function processNextJob(
  prisma: PrismaClient,
  workerId = `worker-${process.pid}`,
): Promise<boolean> {
  await reconcileExpiredLeases(prisma);
  const job = await leaseNextJob(prisma, workerId);
  if (!job) return false;
  if (!job.leaseToken || !job.leaseOwner || !job.leaseExpiresAt)
    throw new Error("Acquired job is missing its lease identity.");
  const lease: JobLease = {
    jobId: job.id,
    leaseToken: job.leaseToken,
    workerId: job.leaseOwner,
    leaseExpiresAt: job.leaseExpiresAt,
  };
  const durationMs = leaseDurationMs(getServerEnv());
  let leaseLost = false;
  const leaseAbort = new AbortController();
  const stopHeartbeat = startLeaseHeartbeat({
    prisma,
    lease,
    durationMs,
    onLeaseLost: () => {
      leaseLost = true;
      leaseAbort.abort();
    },
  });
  // A cancel stops the provider call (the abort signal) and, through the
  // lease fence, every later result write.
  const cancelWatch = setInterval(() => {
    void cancelRequested(prisma, job.id).then(
      (cancelled) => {
        if (cancelled) leaseAbort.abort();
      },
      () => undefined,
    );
  }, CANCEL_POLL_MS);
  cancelWatch.unref();
  const fencedPrisma = createLeaseFencedPrisma(prisma, lease);
  try {
    await runWithGenerationSignal(leaseAbort.signal, () =>
      dispatchJob(fencedPrisma, job),
    );
  } catch (error: unknown) {
    if (
      !(error instanceof LeaseLostError) &&
      !(error instanceof JobCancelledError) &&
      !leaseLost
    )
      throw error;
  } finally {
    clearInterval(cancelWatch);
    stopHeartbeat();
    if (!leaseLost) await finishCancelledJob(prisma, lease);
    await releaseJobLease(prisma, lease);
  }
  return true;
}

// A handler that stopped on a cancel without recording it (the error left
// the handler) still ends CANCELLED. Saved results keep their status.
async function finishCancelledJob(prisma: PrismaClient, lease: JobLease) {
  const now = new Date();
  const { count } = await prisma.generationJob.updateMany({
    where: {
      id: lease.jobId,
      leaseToken: lease.leaseToken,
      cancelRequestedAt: { not: null },
      status: { in: ["QUEUED", "RUNNING", "VALIDATING", "SAVING", "FAILED"] },
    },
    data: { status: "CANCELLED", safeErrorCode: "CANCELLED", completedAt: now },
  });
  if (count > 0)
    await prisma.generationJobStep.updateMany({
      where: {
        jobId: lease.jobId,
        status: { in: ["PENDING", "RUNNING", "FAILED"] },
      },
      data: { status: "CANCELLED", completedAt: now },
    });
}

async function dispatchJob(fencedPrisma: PrismaClient, job: LeaseRow) {
  // Transformations work the same way for every content module.
  if ((job.request as { kind?: string }).kind === "CONTENT_TRANSFORM") {
    await handleContentTransformJob(fencedPrisma, job);
  } else if (job.module === "COPY") {
    const request = job.request as { kind?: string };
    if (request.kind?.startsWith("COPY_"))
      await handleCopyJob(fencedPrisma, job);
    else await handleContentItemJob(fencedPrisma, job);
  } else if (job.module === "WEBSITE") {
    await handleWebsiteJob(fencedPrisma, job);
  } else if (job.module === "SOCIAL") {
    await handleSocialJob(fencedPrisma, job);
  } else if (job.module === "ADS") {
    await handleAdsJob(fencedPrisma, job);
  } else if (job.module === "VIDEO") {
    await handleVideoJob(fencedPrisma, job);
  } else if (job.module === "CALENDAR") {
    await handleCalendarJob(fencedPrisma, job);
  } else {
    await handleBrandProfileJob(fencedPrisma, job);
  }
}
