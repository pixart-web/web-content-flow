import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { JobStatus } from "@/domain/studio-contracts/studio-contracts";
import { cancelRender } from "@/server/video/video-render-service";

// Fase 04 (Creative Processing Engine, decision D-8): one engine over the
// two job tables. GenerationJob (text, with leases, steps and parent jobs)
// and VideoRender (renders and assemblies, driven in the web process) keep
// their tables; this module gives them one status vocabulary (the Job
// contract in studio-contracts), one way to cancel and one list per
// project. Merging the tables was weighed and set aside (doc 61, D-8):
// GenerationJob is used in some 25 files with nine statuses, and the
// contract is met by both as they are.

export type JobKind = "generation" | "video-render";
export type JobRef = Readonly<{ kind: JobKind; id: string }>;

type GenerationStatus =
  | "PREPARING"
  | "QUEUED"
  | "RUNNING"
  | "VALIDATING"
  | "SAVING"
  | "PARTIAL"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

// PARTIAL is a parent job whose children ended in different ways: what it
// saved is complete (each child saves whole results), so it is a success
// with fewer outputs.
const fromGeneration: Record<GenerationStatus, JobStatus> = {
  PREPARING: "QUEUED",
  QUEUED: "QUEUED",
  RUNNING: "RUNNING",
  VALIDATING: "RUNNING",
  SAVING: "RUNNING",
  PARTIAL: "SUCCEEDED",
  COMPLETED: "SUCCEEDED",
  FAILED: "FAILED",
  CANCELLED: "CANCELLED",
};

const videoStatuses = new Set<JobStatus>([
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
  "CANCELLED",
]);

export function contractStatus(kind: JobKind, status: string): JobStatus {
  if (kind === "generation") {
    const mapped = fromGeneration[status as GenerationStatus];
    if (!mapped) throw new Error(`Unknown generation status ${status}.`);
    return mapped;
  }
  if (!videoStatuses.has(status as JobStatus))
    throw new Error(`Unknown render status ${status}.`);
  return status as JobStatus;
}

export type CancelOutcome =
  | "CANCELLED" // stopped before it ran
  | "CANCEL_REQUESTED" // running: it stops before saving any result
  | "ALREADY_FINISHED"
  | "NOT_FOUND";

const WAITING = ["PREPARING", "QUEUED"] as const;
const ACTIVE = ["RUNNING", "VALIDATING", "SAVING"] as const;

export async function cancelGenerationJob(
  prisma: PrismaClient,
  input: { userId: string; jobId: string },
): Promise<CancelOutcome> {
  const owned = { id: input.jobId, project: { userId: input.userId } };
  const job = await prisma.generationJob.findFirst({
    where: owned,
    select: { id: true, parentJobId: true },
  });
  if (!job) return "NOT_FOUND";
  const outcome = await cancelOne(prisma, job.id);
  // A parent job stops its children too, then settles once none is left.
  const children = await prisma.generationJob.findMany({
    where: { parentJobId: job.id },
    select: { id: true },
  });
  for (const child of children) await cancelOne(prisma, child.id);
  if (children.length) await settleParent(prisma, job.id);
  return outcome;
}

async function cancelOne(
  prisma: PrismaClient,
  jobId: string,
): Promise<CancelOutcome> {
  const now = new Date();
  // Waiting: no worker holds it, so it ends now. The worker leases only
  // QUEUED rows (FOR UPDATE SKIP LOCKED), so the two cannot both win.
  const waiting = await prisma.generationJob.updateMany({
    where: { id: jobId, status: { in: [...WAITING] } },
    data: {
      status: "CANCELLED",
      safeErrorCode: "CANCELLED",
      cancelRequestedAt: now,
      completedAt: now,
    },
  });
  if (waiting.count > 0) {
    await prisma.generationJobStep.updateMany({
      where: { jobId, status: { in: ["PENDING", "RUNNING"] } },
      data: { status: "CANCELLED", completedAt: now },
    });
    return "CANCELLED";
  }
  // Running: the worker sees the request, aborts the provider call and
  // refuses every later result write (job-lease fence).
  const active = await prisma.generationJob.updateMany({
    where: { id: jobId, status: { in: [...ACTIVE] } },
    data: { cancelRequestedAt: now },
  });
  return active.count > 0 ? "CANCEL_REQUESTED" : "ALREADY_FINISHED";
}

// Mirrors the handlers' aggregateParent for children cancelled before any
// worker ran them (no worker is left to aggregate the parent).
async function settleParent(prisma: PrismaClient, parentId: string) {
  const children = await prisma.generationJob.findMany({
    where: { parentJobId: parentId },
    select: { status: true },
  });
  if (
    !children.every((child) =>
      ["COMPLETED", "FAILED", "CANCELLED"].includes(child.status),
    )
  )
    return;
  const completed = children.filter(
    (child) => child.status === "COMPLETED",
  ).length;
  const status =
    completed === children.length
      ? "COMPLETED"
      : completed > 0
        ? "PARTIAL"
        : "CANCELLED";
  const now = new Date();
  const { count } = await prisma.generationJob.updateMany({
    where: { id: parentId, status: { in: [...WAITING, ...ACTIVE] } },
    data: {
      status,
      completedAt: now,
      safeErrorCode: status === "CANCELLED" ? "CANCELLED" : null,
    },
  });
  if (count > 0)
    await prisma.generationJobStep.updateMany({
      where: { jobId: parentId, status: { in: ["PENDING", "RUNNING"] } },
      data: {
        status: status === "CANCELLED" ? "CANCELLED" : "COMPLETED",
        completedAt: now,
      },
    });
}

export async function cancelJob(
  prisma: PrismaClient,
  input: { userId: string; ref: JobRef },
): Promise<CancelOutcome> {
  if (input.ref.kind === "generation")
    return cancelGenerationJob(prisma, {
      userId: input.userId,
      jobId: input.ref.id,
    });
  const render = await prisma.videoRender.findFirst({
    where: { id: input.ref.id, project: { userId: input.userId } },
    select: { status: true },
  });
  if (!render) return "NOT_FOUND";
  if (!["QUEUED", "RUNNING"].includes(render.status)) return "ALREADY_FINISHED";
  await cancelRender(prisma, { userId: input.userId, renderId: input.ref.id });
  const after = await prisma.videoRender.findUnique({
    where: { id: input.ref.id },
    select: { status: true },
  });
  return after?.status === "CANCELLED" ? "CANCELLED" : "ALREADY_FINISHED";
}

export type EngineJob = Readonly<{
  ref: JobRef;
  projectId: string;
  // generation: the module (COPY, ADS…); video-render: comfyui, minimax, ffmpeg.
  label: string;
  status: JobStatus;
  sourceStatus: string;
  cancelRequested: boolean;
  createdAt: Date;
  completedAt: Date | null;
}>;

// Every job of a project, newest first, in the contract's vocabulary.
export async function listProjectJobs(
  prisma: PrismaClient,
  input: { userId: string; projectId: string; limit?: number },
): Promise<EngineJob[]> {
  const take = Math.min(Math.max(input.limit ?? 50, 1), 200);
  const where = {
    projectId: input.projectId,
    project: { userId: input.userId },
  };
  const [generation, renders] = await Promise.all([
    prisma.generationJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        projectId: true,
        module: true,
        status: true,
        cancelRequestedAt: true,
        createdAt: true,
        completedAt: true,
      },
    }),
    prisma.videoRender.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        projectId: true,
        provider: true,
        status: true,
        createdAt: true,
        completedAt: true,
      },
    }),
  ]);
  return [
    ...generation.map((job): EngineJob => ({
      ref: { kind: "generation", id: job.id },
      projectId: job.projectId,
      label: job.module,
      status: contractStatus("generation", job.status),
      sourceStatus: job.status,
      cancelRequested: job.cancelRequestedAt !== null,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    })),
    ...renders.map((render): EngineJob => ({
      ref: { kind: "video-render", id: render.id },
      projectId: render.projectId,
      label: render.provider,
      status: contractStatus("video-render", render.status),
      sourceStatus: render.status,
      cancelRequested: render.status === "CANCELLED",
      createdAt: render.createdAt,
      completedAt: render.completedAt,
    })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, take);
}
