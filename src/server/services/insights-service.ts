import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  compare,
  type Comparison,
  dailyBuckets,
  type PeriodDays,
  periodWindows,
} from "@/domain/insights/periods";
import {
  WORKFLOW_STATUSES,
  type WorkflowStatus,
} from "@/domain/workflow/content-workflow";

export type ActivityEntry = {
  id: string;
  at: Date;
  projectId: string;
  projectName: string;
  kind:
    | "status"
    | "generated"
    | "edited"
    | "restored"
    | "brand"
    | "knowledge"
    | "job-failed"
    | "project";
  summary: string;
  href: string | null;
};

export type Insights = {
  days: PeriodDays;
  created: Comparison;
  approved: Comparison;
  published: Comparison;
  generations: Comparison;
  failedGenerations: number;
  createdDaily: number[];
  byStatus: Record<WorkflowStatus, number>;
  byModule: { module: string; count: number }[];
  waiting: {
    id: string;
    title: string;
    module: string;
    projectId: string;
    projectName: string;
    updatedAt: Date;
  }[];
  ai: {
    runs: number;
    localRuns: number;
    cloudRuns: number;
    mockRuns: number;
    tokens: number;
    medianLatencyMs: number | null;
    estimatedCost: { amount: number; currency: string } | null;
    models: { model: string; runs: number }[];
  };
  projects: {
    id: string;
    name: string;
    brandName: string;
    items: number;
    approved: number;
    published: number;
    waiting: number;
    lastActivity: Date;
  }[];
  activity: ActivityEntry[];
};

function itemHref(projectId: string, module: string, itemId: string) {
  return `/app/projects/${projectId}/content/${module.toLocaleLowerCase()}/${itemId}`;
}

/**
 * Analytics & activity for the signed-in owner, optionally for one project.
 * Everything is read from this workspace's own tables: no tracking service.
 */
export async function getInsights(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId?: string | undefined;
    days: PeriodDays;
    now?: Date;
  },
): Promise<Insights> {
  const now = input.now ?? new Date();
  const { currentStart, previousStart } = periodWindows(input.days, now);
  const projectWhere = {
    userId: input.userId,
    ...(input.projectId ? { id: input.projectId } : {}),
  };
  const itemWhere = { project: projectWhere };

  const [
    items,
    createdCurrent,
    createdPrevious,
    statusEvents,
    jobs,
    usage,
    versions,
    brandVersions,
    knowledge,
    projects,
  ] = await Promise.all([
    prisma.contentItem.findMany({
      where: { ...itemWhere, type: { not: "FOUNDATION_COPY" } },
      select: {
        id: true,
        title: true,
        module: true,
        status: true,
        projectId: true,
        updatedAt: true,
        project: { select: { name: true } },
      },
    }),
    prisma.contentItem.findMany({
      where: { ...itemWhere, createdAt: { gte: currentStart } },
      select: { createdAt: true },
    }),
    prisma.contentItem.count({
      where: {
        ...itemWhere,
        createdAt: { gte: previousStart, lt: currentStart },
      },
    }),
    prisma.activityEvent.findMany({
      where: {
        project: projectWhere,
        createdAt: { gte: previousStart },
      },
      select: {
        id: true,
        kind: true,
        summary: true,
        metadata: true,
        subjectId: true,
        createdAt: true,
        projectId: true,
        project: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.generationJob.findMany({
      where: { project: projectWhere, createdAt: { gte: previousStart } },
      select: {
        id: true,
        status: true,
        module: true,
        createdAt: true,
        projectId: true,
        safeErrorCode: true,
        project: { select: { name: true } },
      },
    }),
    prisma.generationUsage.findMany({
      where: { project: projectWhere, createdAt: { gte: currentStart } },
      select: {
        provider: true,
        modelId: true,
        totalTokens: true,
        latencyMs: true,
        estimatedCostMinorUnits: true,
        currency: true,
      },
    }),
    prisma.contentItemVersion.findMany({
      where: { contentItem: itemWhere, createdAt: { gte: currentStart } },
      select: {
        id: true,
        source: true,
        versionNumber: true,
        createdAt: true,
        contentItem: {
          select: {
            id: true,
            title: true,
            module: true,
            projectId: true,
            project: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.brandProfileVersion.findMany({
      where: {
        brandProfile: { project: projectWhere },
        createdAt: { gte: currentStart },
      },
      select: {
        id: true,
        versionNumber: true,
        createdAt: true,
        brandProfile: {
          select: { projectId: true, project: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.knowledgeDocument.findMany({
      where: { project: projectWhere, createdAt: { gte: currentStart } },
      select: {
        id: true,
        title: true,
        createdAt: true,
        projectId: true,
        project: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.project.findMany({
      where: projectWhere,
      select: {
        id: true,
        name: true,
        brandName: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const transitionsTo = (status: WorkflowStatus, from: Date, to?: Date) =>
    statusEvents.filter((event) => {
      const metadata = event.metadata as { to?: string } | null;
      return (
        event.kind === "content.status" &&
        metadata?.to === status &&
        event.createdAt >= from &&
        (!to || event.createdAt < to)
      );
    }).length;

  const byStatus = Object.fromEntries(
    WORKFLOW_STATUSES.map((status) => [
      status,
      items.filter((item) => item.status === status).length,
    ]),
  ) as Record<WorkflowStatus, number>;
  const moduleCounts = new Map<string, number>();
  for (const item of items)
    moduleCounts.set(item.module, (moduleCounts.get(item.module) ?? 0) + 1);

  const jobsCurrent = jobs.filter((job) => job.createdAt >= currentStart);
  const latencies = usage
    .map((entry) => entry.latencyMs)
    .filter((value): value is number => typeof value === "number")
    .sort((a, b) => a - b);
  const costs = usage.filter(
    (entry) => entry.estimatedCostMinorUnits !== null && entry.currency,
  );
  const modelCounts = new Map<string, number>();
  for (const entry of usage)
    modelCounts.set(entry.modelId, (modelCounts.get(entry.modelId) ?? 0) + 1);

  const activity: ActivityEntry[] = [
    ...statusEvents
      .filter((event) => event.createdAt >= currentStart)
      .map((event): ActivityEntry => ({
        id: `e-${event.id}`,
        at: event.createdAt,
        projectId: event.projectId,
        projectName: event.project.name,
        kind: "status",
        summary: event.summary,
        href: null,
      })),
    ...versions.map((version): ActivityEntry => {
      const kind =
        version.source === "MANUAL_EDIT"
          ? "edited"
          : version.source === "RESTORED"
            ? "restored"
            : "generated";
      const verb =
        kind === "edited"
          ? `edited (v${version.versionNumber})`
          : kind === "restored"
            ? `restored as v${version.versionNumber}`
            : version.source === "REGENERATED"
              ? `regenerated (v${version.versionNumber})`
              : "generated";
      return {
        id: `v-${version.id}`,
        at: version.createdAt,
        projectId: version.contentItem.projectId,
        projectName: version.contentItem.project.name,
        kind,
        summary: `“${version.contentItem.title}” ${verb}.`,
        href: itemHref(
          version.contentItem.projectId,
          version.contentItem.module,
          version.contentItem.id,
        ),
      };
    }),
    ...brandVersions.map((version): ActivityEntry => ({
      id: `b-${version.id}`,
      at: version.createdAt,
      projectId: version.brandProfile.projectId,
      projectName: version.brandProfile.project.name,
      kind: "brand",
      summary: `Brand Profile v${version.versionNumber} saved.`,
      href: `/app/projects/${version.brandProfile.projectId}/brand-profile`,
    })),
    ...knowledge.map((document): ActivityEntry => ({
      id: `k-${document.id}`,
      at: document.createdAt,
      projectId: document.projectId,
      projectName: document.project.name,
      kind: "knowledge",
      summary: `Knowledge document “${document.title}” added.`,
      href: `/app/projects/${document.projectId}/knowledge`,
    })),
    ...jobsCurrent
      .filter((job) => job.status === "FAILED")
      .map((job): ActivityEntry => ({
        id: `j-${job.id}`,
        at: job.createdAt,
        projectId: job.projectId,
        projectName: job.project.name,
        kind: "job-failed",
        summary: `${job.module.replaceAll("_", " ").toLocaleLowerCase()} generation failed${job.safeErrorCode ? ` (${job.safeErrorCode})` : ""}.`,
        href: `/app/projects/${job.projectId}`,
      })),
    ...projects
      .filter((project) => project.createdAt >= currentStart)
      .map((project): ActivityEntry => ({
        id: `p-${project.id}`,
        at: project.createdAt,
        projectId: project.id,
        projectName: project.name,
        kind: "project",
        summary: `Project “${project.name}” created.`,
        href: `/app/projects/${project.id}`,
      })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 60);

  const lastActivity = new Map<string, Date>();
  for (const entry of activity)
    if (!lastActivity.has(entry.projectId))
      lastActivity.set(entry.projectId, entry.at);

  return {
    days: input.days,
    created: compare(createdCurrent.length, createdPrevious),
    approved: compare(
      transitionsTo("APPROVED", currentStart),
      transitionsTo("APPROVED", previousStart, currentStart),
    ),
    published: compare(
      transitionsTo("PUBLISHED", currentStart),
      transitionsTo("PUBLISHED", previousStart, currentStart),
    ),
    generations: compare(jobsCurrent.length, jobs.length - jobsCurrent.length),
    failedGenerations: jobsCurrent.filter((job) => job.status === "FAILED")
      .length,
    createdDaily: dailyBuckets(
      createdCurrent.map((item) => item.createdAt),
      Math.min(input.days, 30),
      now,
    ),
    byStatus,
    byModule: [...moduleCounts.entries()]
      .map(([module, count]) => ({ module, count }))
      .sort((a, b) => b.count - a.count),
    waiting: items
      .filter((item) => item.status === "DRAFT")
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, 8)
      .map((item) => ({
        id: item.id,
        title: item.title,
        module: item.module,
        projectId: item.projectId,
        projectName: item.project.name,
        updatedAt: item.updatedAt,
      })),
    ai: {
      runs: usage.length,
      localRuns: usage.filter((entry) => entry.provider === "LOCAL").length,
      cloudRuns: usage.filter((entry) => entry.provider === "OPENAI").length,
      mockRuns: usage.filter((entry) => entry.provider === "MOCK").length,
      tokens: usage.reduce(
        (total, entry) => total + (entry.totalTokens ?? 0),
        0,
      ),
      medianLatencyMs:
        latencies.length === 0
          ? null
          : latencies[Math.floor(latencies.length / 2)]!,
      estimatedCost:
        costs.length === 0
          ? null
          : {
              amount:
                costs.reduce(
                  (total, entry) =>
                    total + Number(entry.estimatedCostMinorUnits ?? 0),
                  0,
                ) / 100,
              currency: costs[0]!.currency!,
            },
      models: [...modelCounts.entries()]
        .map(([model, runs]) => ({ model, runs }))
        .sort((a, b) => b.runs - a.runs)
        .slice(0, 5),
    },
    projects: projects.map((project) => {
      const own = items.filter((item) => item.projectId === project.id);
      return {
        id: project.id,
        name: project.name,
        brandName: project.brandName,
        items: own.length,
        approved: own.filter((item) => item.status === "APPROVED").length,
        published: own.filter((item) => item.status === "PUBLISHED").length,
        waiting: own.filter((item) => item.status === "DRAFT").length,
        lastActivity: lastActivity.get(project.id) ?? project.updatedAt,
      };
    }),
    activity,
  };
}
