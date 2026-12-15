import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { AgentArea } from "@/domain/automation/automation";
import { BrandProfileSchema } from "@/domain/brand-profile/brand-profile-schema";
import { localAssist } from "@/server/ai/local-assist";
import { notify } from "@/server/notifications/notification-service";

import { enqueueTopicBatch } from "./batch-service";

// Area agents: scheduled reviewers that look at one area of a project and
// propose work. They never publish or approve: new content arrives on the
// board as drafts, and findings arrive as notifications.

export type AgentResult = { ok: boolean; message: string };

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();

/** Topic ideas: the local model when it is configured, else the brand's own
 * key messages that no existing item covers yet. */
async function topicIdeas(
  brand: ReturnType<typeof BrandProfileSchema.parse>,
  existingTitles: string[],
  count: number,
) {
  const covered = existingTitles.map(normalize);
  const uncovered = brand.keyMarketingMessages.filter(
    (message) =>
      !covered.some((title) =>
        normalize(message)
          .split(/\s+/)
          .filter((word) => word.length > 4)
          .slice(0, 3)
          .every((word) => title.includes(word)),
      ),
  );
  const assisted = await localAssist({
    system:
      "You suggest content topics for a brand. Answer with one topic per line, no numbering, no quotes, at most 12 words each. Use only facts given.",
    user: `Brand summary: ${brand.brandSummary}\nAudience: ${brand.targetAudienceSummary}\nKey messages: ${brand.keyMarketingMessages.join("; ")}\nAlready written: ${existingTitles.slice(0, 30).join("; ")}\nSuggest ${count} new topics.`,
    maxTokens: 200,
    timeoutMs: 60_000,
  });
  const fromModel = (assisted ?? "")
    .split("\n")
    .map((line) => line.replace(/^[-*\d.)\s]+/, "").trim())
    .filter((line) => line.length >= 8 && line.length <= 200);
  const topics = [...fromModel, ...uncovered].slice(0, count);
  return topics;
}

export async function runAgent(
  prisma: PrismaClient,
  input: {
    projectId: string;
    userId: string;
    area: AgentArea;
    maxProposals: number;
    runKey: string;
  },
): Promise<AgentResult> {
  const project = await prisma.project.findUnique({
    where: { id: input.projectId },
    include: { currentBrandProfileVersion: true },
  });
  if (!project) return { ok: false, message: "The project no longer exists." };
  const base = `/app/projects/${project.id}`;

  if (input.area === "PRODUCTION") {
    const now = new Date();
    const [overdue, waiting] = await Promise.all([
      prisma.contentItem.findMany({
        where: {
          projectId: project.id,
          dueDate: { lt: now },
          status: { not: "PUBLISHED" },
        },
        select: { title: true },
        take: 10,
      }),
      prisma.contentItem.count({
        where: {
          projectId: project.id,
          status: "DRAFT",
          updatedAt: { lt: new Date(now.getTime() - 7 * 86_400_000) },
        },
      }),
    ]);
    if (!overdue.length && !waiting)
      return { ok: true, message: "The board is on track." };
    await notify(prisma, {
      userId: input.userId,
      projectId: project.id,
      kind: "agent.production",
      title: `${project.name}: ${overdue.length} overdue, ${waiting} waiting for review`,
      body: overdue.map((item) => item.title).join("\n") || null,
      href: `${base}/board`,
    });
    return { ok: true, message: "Board review sent as a notification." };
  }

  if (input.area === "SEO") {
    const { getProjectSeo } = await import("@/server/services/seo-service");
    const seo = await getProjectSeo(prisma, project);
    const failing = seo.report.pages
      .flatMap((page) =>
        page.checks
          .filter((check) => check.status === "fail")
          .map((check) => `${page.document.name}: ${check.label}`),
      )
      .concat(
        seo.report.siteChecks
          .filter((check) => check.status === "fail")
          .map((check) => `Site: ${check.label}`),
      );
    if (!failing.length)
      return {
        ok: true,
        message: `SEO score ${seo.report.score}/100, nothing failing.`,
      };
    await notify(prisma, {
      userId: input.userId,
      projectId: project.id,
      kind: "agent.seo",
      title: `${project.name}: SEO ${seo.report.score}/100, ${failing.length} check(s) failing`,
      body: failing.slice(0, input.maxProposals * 3).join("\n"),
      href: `${base}/seo`,
    });
    return { ok: true, message: `${failing.length} SEO fix(es) proposed.` };
  }

  if (!project.currentBrandProfileVersion)
    return { ok: false, message: "Generate the Brand Profile first." };
  const brand = BrandProfileSchema.safeParse(
    project.currentBrandProfileVersion.snapshot,
  );
  if (!brand.success)
    return { ok: false, message: "The Brand Profile cannot be read." };

  if (input.area === "SOCIAL") {
    // Repurpose recent approved or published pieces that have no social
    // follow-up yet; otherwise propose posts on uncovered key messages.
    const sources = await prisma.contentItem.findMany({
      where: {
        projectId: project.id,
        module: { in: ["COPY", "WEBSITE", "VIDEO"] },
        status: { in: ["APPROVED", "PUBLISHED"] },
        NOT: { type: "FOUNDATION_COPY" },
      },
      orderBy: { updatedAt: "desc" },
      take: 20,
      select: { id: true, title: true },
    });
    const repurposed = await prisma.activityEvent.findMany({
      where: {
        projectId: project.id,
        kind: "content.repurposed",
        subjectId: { in: sources.map((source) => source.id) },
      },
      select: { subjectId: true },
    });
    const done = new Set(repurposed.map((event) => event.subjectId));
    const fresh = sources.filter((source) => !done.has(source.id));
    if (fresh.length) {
      const { repurposeContent } =
        await import("@/server/services/repurpose-service");
      let queued = 0;
      for (const source of fresh.slice(0, input.maxProposals)) {
        const result = await repurposeContent(prisma, {
          userId: input.userId,
          itemId: source.id,
          request: { target: "SOCIAL_POSTS", platforms: ["LINKEDIN"] },
        });
        if (result.ok) queued += result.value.jobIds.length;
      }
      await notify(prisma, {
        userId: input.userId,
        projectId: project.id,
        kind: "agent.social",
        title: `${project.name}: ${queued} social draft(s) proposed`,
        body: fresh
          .slice(0, input.maxProposals)
          .map((source) => `From: ${source.title}`)
          .join("\n"),
        href: `${base}/board`,
      });
      return {
        ok: true,
        message: `${queued} social draft(s) queued for review.`,
      };
    }
  }

  const titles = (
    await prisma.contentItem.findMany({
      where: { projectId: project.id },
      select: { title: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    })
  ).map((item) => item.title);
  const topics = await topicIdeas(brand.data, titles, input.maxProposals);
  if (!topics.length)
    return {
      ok: true,
      message: "No new topics: the key messages are covered.",
    };
  const batch = await enqueueTopicBatch(prisma, {
    projectId: project.id,
    type: input.area === "SOCIAL" ? "SOCIAL_POST" : "NEWS_ARTICLE",
    ...(input.area === "SOCIAL" ? { platform: "LINKEDIN" } : {}),
    topics,
    runKey: input.runKey,
  });
  if (batch.skipped) return { ok: false, message: batch.skipped };
  await notify(prisma, {
    userId: input.userId,
    projectId: project.id,
    kind: `agent.${input.area.toLocaleLowerCase()}`,
    title: `${project.name}: ${batch.jobIds.length} draft(s) proposed`,
    body: topics.join("\n"),
    href: `${base}/board`,
  });
  return {
    ok: true,
    message: `${batch.jobIds.length} draft(s) queued for review.`,
  };
}
