import type { PrismaClient } from "@/generated/prisma/client";
import { getServerEnv, type ServerEnv } from "@/lib/env/server";

export type JobLease = Readonly<{
  jobId: string;
  leaseToken: string;
  workerId: string;
  leaseExpiresAt: Date;
}>;

export class LeaseLostError extends Error {
  constructor() {
    super("The generation job lease is no longer owned by this worker.");
    this.name = "LeaseLostError";
  }
}

export function leaseDurationMs(env: ServerEnv) {
  return Math.max(90_000, env.AI_REQUEST_TIMEOUT_MS + 30_000);
}

export function leaseRenewalIntervalMs(durationMs: number) {
  return Math.max(5_000, Math.floor(durationMs / 3) - 1_000);
}

export class JobCancelledError extends Error {
  constructor() {
    super("The generation job was cancelled.");
    this.name = "JobCancelledError";
  }
}

// Writes that only record the job's own progress or usage. Anything else
// is a result (content, versions, events) and stops once a cancel is asked.
const bookkeepingModels = new Set([
  "GenerationJob",
  "GenerationJobStep",
  "GenerationUsage",
  "UsageReservation",
]);

export async function assertJobLease(
  prisma: PrismaClient,
  lease: JobLease,
  options: { result?: boolean } = {},
): Promise<void> {
  const rows = await prisma.$queryRaw<
    { owned: boolean; cancelRequested: boolean }[]
  >`
    SELECT
      EXISTS (
        SELECT 1 FROM "GenerationJob"
        WHERE id = ${lease.jobId}
          AND "leaseToken" = ${lease.leaseToken}
          AND "leaseOwner" = ${lease.workerId}
          AND "leaseExpiresAt" > NOW()
      ) AS owned,
      EXISTS (
        SELECT 1 FROM "GenerationJob"
        WHERE id = ${lease.jobId} AND "cancelRequestedAt" IS NOT NULL
      ) AS "cancelRequested"
  `;
  if (!rows[0]?.owned) throw new LeaseLostError();
  if (options.result && rows[0].cancelRequested) throw new JobCancelledError();
}

export async function cancelRequested(prisma: PrismaClient, jobId: string) {
  const job = await prisma.generationJob.findUnique({
    where: { id: jobId },
    select: { cancelRequestedAt: true },
  });
  return Boolean(job?.cancelRequestedAt);
}

export async function renewJobLease(
  prisma: PrismaClient,
  lease: JobLease,
  durationMs: number,
) {
  const rows = await prisma.$queryRaw<{ leaseExpiresAt: Date }[]>`
    UPDATE "GenerationJob"
    SET "leaseExpiresAt" = NOW() + (${durationMs} * INTERVAL '1 millisecond'),
        "lastLeaseHeartbeatAt" = NOW(),
        "updatedAt" = NOW()
    WHERE id = ${lease.jobId}
      AND "leaseToken" = ${lease.leaseToken}
      AND "leaseOwner" = ${lease.workerId}
      AND "leaseExpiresAt" > NOW()
      AND status IN ('RUNNING', 'VALIDATING', 'SAVING')
    RETURNING "leaseExpiresAt"
  `;
  if (!rows[0]) throw new LeaseLostError();
  return rows[0].leaseExpiresAt;
}

export async function releaseJobLease(prisma: PrismaClient, lease: JobLease) {
  return prisma.generationJob.updateMany({
    where: {
      id: lease.jobId,
      leaseToken: lease.leaseToken,
      leaseOwner: lease.workerId,
      status: { in: ["COMPLETED", "FAILED", "PARTIAL", "CANCELLED"] },
    },
    data: {
      leaseToken: null,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastLeaseHeartbeatAt: null,
    },
  });
}

const mutationOperations = new Set([
  "create",
  "createMany",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
]);
const retryableProviderErrors = new Set([
  "TRANSIENT_NETWORK",
  "TIMEOUT",
  "RATE_LIMITED",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_SERVER_ERROR",
]);

// Automatic retries stop at whichever is lower: the job's own maxAttempts or
// AI_MAX_RETRIES + 1 total attempts. Manual retries still use maxAttempts.
export function automaticRetryAllowed(input: {
  attempt: number;
  maxAttempts: number;
  maxRetries: number;
}) {
  return input.attempt < Math.min(input.maxAttempts, input.maxRetries + 1);
}

export function retryDelayMs(attempt: number, retryAfterMs?: number) {
  const schedule = [5_000, 15_000, 45_000, 120_000] as const;
  const base =
    schedule[Math.min(Math.max(attempt - 1, 0), schedule.length - 1)]!;
  const deterministicJitter = Math.round(
    (base * (((attempt * 37) % 21) - 10)) / 100,
  );
  const computed = base + deterministicJitter;
  const providerDelay =
    retryAfterMs === undefined
      ? 0
      : Math.min(Math.max(retryAfterMs, 1_000), 300_000);
  return Math.min(Math.max(computed, providerDelay, 1_000), 300_000);
}

export function createLeaseFencedPrisma(
  prisma: PrismaClient,
  lease: JobLease,
): PrismaClient {
  const scoped = prisma.$extends({
    name: "generation-job-lease-fence",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (mutationOperations.has(operation))
            await assertJobLease(prisma, lease, {
              result: !bookkeepingModels.has(model ?? ""),
            });
          if (operation === "update" && model === "GenerationJob") {
            const mutableArgs = args as {
              where?: { id?: string };
              data?: Record<string, unknown>;
            };
            const isLeasedJob = mutableArgs.where?.id === lease.jobId;
            const status = mutableArgs.data?.status;
            const safeErrorCode = mutableArgs.data?.safeErrorCode;
            // A job that fails after a cancel was asked ends CANCELLED, and
            // is never scheduled for an automatic retry. A job that already
            // saved its results (COMPLETED, PARTIAL) keeps them.
            // This also covers a parent job aggregated by its last child.
            const targetId = mutableArgs.where?.id;
            const cancelled =
              typeof targetId === "string" &&
              status === "FAILED" &&
              (await cancelRequested(prisma, targetId));
            if (cancelled && mutableArgs.data) {
              mutableArgs.data = {
                ...mutableArgs.data,
                status: "CANCELLED",
                safeErrorCode: "CANCELLED",
              };
            } else if (
              status === "FAILED" &&
              isLeasedJob &&
              typeof safeErrorCode === "string" &&
              retryableProviderErrors.has(safeErrorCode)
            ) {
              const current = await prisma.generationJob.findUniqueOrThrow({
                where: { id: lease.jobId },
                select: {
                  attempt: true,
                  maxAttempts: true,
                  safeErrorDetails: true,
                },
              });
              if (
                automaticRetryAllowed({
                  attempt: current.attempt,
                  maxAttempts: current.maxAttempts,
                  maxRetries: getServerEnv().AI_MAX_RETRIES,
                })
              ) {
                const details =
                  typeof current.safeErrorDetails === "object" &&
                  current.safeErrorDetails !== null &&
                  !Array.isArray(current.safeErrorDetails)
                    ? (current.safeErrorDetails as Record<string, unknown>)
                    : {};
                const retryAfterMs =
                  typeof details.retryAfterMs === "number"
                    ? details.retryAfterMs
                    : undefined;
                mutableArgs.data = {
                  ...mutableArgs.data,
                  status: "QUEUED",
                  availableAt: new Date(
                    Date.now() + retryDelayMs(current.attempt, retryAfterMs),
                  ),
                  leaseToken: null,
                  leaseOwner: null,
                  leaseExpiresAt: null,
                  lastLeaseHeartbeatAt: null,
                  completedAt: null,
                  safeErrorDetails: {
                    retryScheduled: true,
                    providerError: safeErrorCode,
                    attempt: current.attempt,
                  },
                };
              }
            }
            if (
              mutableArgs.data &&
              ["COMPLETED", "FAILED", "PARTIAL", "CANCELLED"].includes(
                String(mutableArgs.data.status),
              ) &&
              isLeasedJob &&
              mutableArgs.data.status !== "QUEUED"
            ) {
              mutableArgs.data.leaseToken = lease.leaseToken;
              mutableArgs.data.leaseOwner = lease.workerId;
              mutableArgs.data.leaseExpiresAt = lease.leaseExpiresAt;
            }
          }
          return query(args);
        },
      },
    },
  });
  return scoped as unknown as PrismaClient;
}

export function startLeaseHeartbeat(input: {
  prisma: PrismaClient;
  lease: JobLease;
  durationMs: number;
  onLeaseLost: () => void;
}) {
  const interval = leaseRenewalIntervalMs(input.durationMs);
  let stopped = false;
  const timer = setInterval(() => {
    void renewJobLease(input.prisma, input.lease, input.durationMs).catch(
      () => {
        if (!stopped) input.onLeaseLost();
      },
    );
  }, interval);
  timer.unref();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
