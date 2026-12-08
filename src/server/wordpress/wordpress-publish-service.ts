import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import {
  canPublishLive,
  PublishRequestSchema,
  textToHtml,
  wordPressStatus,
  workflowStatusAfter,
} from "@/domain/wordpress/wordpress";
import { WorkflowStatusSchema } from "@/domain/workflow/content-workflow";
import type { Result } from "@/lib/result/result";
import { changeContentStatus } from "@/server/services/content-workflow-service";

import { savePost, WordPressError } from "./wordpress-client";
import { getWordPressConnection } from "./wordpress-settings";

type PublishError = {
  code:
    "NOT_FOUND" | "VALIDATION" | "NOT_CONNECTED" | "NOT_APPROVED" | "WORDPRESS";
  message: string;
};

/** The excerpt WordPress shows in lists: the item's meta description. */
function excerptOf(snapshot: Record<string, unknown>) {
  const seo = snapshot.seo as { metaDescription?: unknown } | undefined;
  const value = seo?.metaDescription ?? snapshot.metaDescription;
  return typeof value === "string" ? value : undefined;
}

export async function publishToWordPress(
  prisma: PrismaClient,
  input: { userId: string; itemId: string; request: unknown },
): Promise<
  Result<
    { link: string; remoteStatus: string; workflowStatus: string | null },
    PublishError
  >
> {
  const request = PublishRequestSchema.safeParse(input.request);
  if (!request.success)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: request.error.issues[0]?.message ?? "Check the options.",
      },
    };
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
    include: { currentVersion: true },
  });
  const definition = item
    ? getContentTypeDefinition(item.module, item.type)
    : null;
  const status = WorkflowStatusSchema.safeParse(item?.status);
  if (!item?.currentVersion || !definition || !status.success)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This content no longer exists." },
    };
  if (request.data.mode !== "draft" && !canPublishLive(status.data))
    return {
      ok: false,
      error: {
        code: "NOT_APPROVED",
        message:
          "Approve this content before publishing or scheduling it. You can send it as a draft now.",
      },
    };
  const connection = await getWordPressConnection(prisma, input.userId);
  if (!connection)
    return {
      ok: false,
      error: {
        code: "NOT_CONNECTED",
        message: "Connect a WordPress site in Settings → WordPress first.",
      },
    };
  const parsed = definition.snapshotSchema.safeParse(
    item.currentVersion.snapshot,
  );
  if (!parsed.success)
    return {
      ok: false,
      error: { code: "VALIDATION", message: "This version cannot be read." },
    };
  const snapshot = parsed.data as never;
  const title = definition.titleFromSnapshot(snapshot);
  const content = textToHtml(definition.copyFormatter(snapshot));
  const excerpt = excerptOf(parsed.data as Record<string, unknown>);
  const existing = await prisma.wordPressPublication.findUnique({
    where: {
      contentItemId_siteUrl_postType: {
        contentItemId: item.id,
        siteUrl: connection.siteUrl,
        postType: request.data.postType,
      },
    },
  });
  let post;
  try {
    post = await savePost(connection, {
      postType: request.data.postType,
      remotePostId: existing?.remotePostId ?? null,
      body: {
        title,
        content,
        ...(excerpt ? { excerpt } : {}),
        status: wordPressStatus(request.data.mode),
        ...(request.data.mode === "schedule"
          ? {
              date_gmt: new Date(request.data.scheduledAt!)
                .toISOString()
                .slice(0, 19),
            }
          : {}),
      },
    });
  } catch (error) {
    return {
      ok: false,
      error: {
        code: "WORDPRESS",
        message:
          error instanceof WordPressError
            ? error.message
            : "WordPress could not be reached.",
      },
    };
  }
  const scheduledAt =
    request.data.mode === "schedule"
      ? new Date(request.data.scheduledAt!)
      : null;
  await prisma.wordPressPublication.upsert({
    where: {
      contentItemId_siteUrl_postType: {
        contentItemId: item.id,
        siteUrl: connection.siteUrl,
        postType: request.data.postType,
      },
    },
    update: {
      remotePostId: post.id,
      remoteStatus: post.status,
      link: post.link,
      versionId: item.currentVersionId,
      scheduledAt,
    },
    create: {
      projectId: item.projectId,
      contentItemId: item.id,
      siteUrl: connection.siteUrl,
      postType: request.data.postType,
      remotePostId: post.id,
      remoteStatus: post.status,
      link: post.link,
      versionId: item.currentVersionId,
      scheduledAt,
    },
  });
  const verb =
    request.data.mode === "draft"
      ? "Sent as a WordPress draft"
      : request.data.mode === "publish"
        ? "Published on WordPress"
        : "Scheduled on WordPress";
  await prisma.activityEvent.create({
    data: {
      projectId: item.projectId,
      actorUserId: input.userId,
      kind: "wordpress.published",
      subjectType: "ContentItem",
      subjectId: item.id,
      summary: `${verb}: ${item.title}`,
      metadata: {
        siteUrl: connection.siteUrl,
        postType: request.data.postType,
        remotePostId: post.id,
        remoteStatus: post.status,
        mode: request.data.mode,
      },
    },
  });
  // Publishing approved content moves it forward on the production board.
  const next = workflowStatusAfter(status.data, request.data.mode);
  if (next)
    await changeContentStatus(prisma, {
      userId: input.userId,
      itemId: item.id,
      expectedStatus: status.data,
      status: next,
      note: verb,
    });
  return {
    ok: true,
    value: { link: post.link, remoteStatus: post.status, workflowStatus: next },
  };
}

export async function listPublications(
  prisma: PrismaClient,
  userId: string,
  itemId: string,
) {
  return prisma.wordPressPublication.findMany({
    where: { contentItemId: itemId, project: { userId } },
    orderBy: { updatedAt: "desc" },
  });
}
