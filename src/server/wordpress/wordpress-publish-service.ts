import "server-only";

import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import {
  canPublishLive,
  htmlToText,
  mediaSlugFor,
  PublishRequestSchema,
  textToHtml,
  wordPressStatus,
  workflowStatusAfter,
} from "@/domain/wordpress/wordpress";
import { WorkflowStatusSchema } from "@/domain/workflow/content-workflow";
import type { Result } from "@/lib/result/result";
import { addKnowledgeDocument } from "@/server/knowledge/knowledge-service";
import { changeContentStatus } from "@/server/services/content-workflow-service";
import { mediaPath } from "@/server/video/media-store";

import {
  ensureMedia,
  ensureTerms,
  getPost,
  listPosts,
  savePost,
  WordPressError,
  type RemotePost,
} from "./wordpress-client";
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
  const featured = request.data.featuredAssetId
    ? await prisma.asset.findFirst({
        where: {
          id: request.data.featuredAssetId,
          projectId: item.projectId,
          mimeType: { startsWith: "image/" },
        },
      })
    : null;
  if (request.data.featuredAssetId && !featured)
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Choose an image from this project's assets.",
      },
    };
  let post;
  try {
    const categories = request.data.categories.length
      ? await ensureTerms(connection, "categories", request.data.categories)
      : undefined;
    const tags = request.data.tags.length
      ? await ensureTerms(connection, "tags", request.data.tags)
      : undefined;
    let featuredMedia: number | undefined;
    if (featured) {
      const bytes = await readFile(mediaPath(featured.storagePath)).catch(
        () => null,
      );
      if (!bytes)
        return {
          ok: false,
          error: {
            code: "VALIDATION",
            message: "The featured image file is missing. Upload it again.",
          },
        };
      featuredMedia = await ensureMedia(connection, {
        slug: mediaSlugFor(featured.sha256),
        fileName: featured.fileName,
        mimeType: featured.mimeType,
        bytes,
        altText: featured.altText,
        title: featured.name,
      });
    }
    post = await savePost(connection, {
      postType: request.data.postType,
      remotePostId: existing?.remotePostId ?? null,
      body: {
        title,
        content,
        ...(excerpt ? { excerpt } : {}),
        status: wordPressStatus(request.data.mode),
        ...(categories ? { categories } : {}),
        ...(tags ? { tags } : {}),
        ...(featuredMedia ? { featured_media: featuredMedia } : {}),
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
        categories: request.data.categories,
        tags: request.data.tags,
        featuredAssetId: featured?.id ?? null,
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

/** Pulls the status of this item's posts from the connected site: a post
 * published by WordPress's scheduler moves the item to Published; a post
 * deleted on the site is marked as such. */
export async function syncPublications(
  prisma: PrismaClient,
  input: { userId: string; itemId?: string; projectId?: string },
): Promise<Result<{ checked: number; changed: number }, PublishError>> {
  const connection = await getWordPressConnection(prisma, input.userId);
  if (!connection)
    return {
      ok: false,
      error: {
        code: "NOT_CONNECTED",
        message: "Connect a WordPress site in Settings → WordPress first.",
      },
    };
  const publications = await prisma.wordPressPublication.findMany({
    where: {
      siteUrl: connection.siteUrl,
      project: { userId: input.userId },
      ...(input.itemId ? { contentItemId: input.itemId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      remoteStatus: { not: "deleted" },
    },
    take: 200,
  });
  let changed = 0;
  for (const publication of publications) {
    let remote: RemotePost | null;
    try {
      remote = await getPost(
        connection,
        publication.postType === "page" ? "page" : "post",
        publication.remotePostId,
      );
    } catch (error) {
      if (error instanceof WordPressError && error.code === "NOT_FOUND")
        remote = null;
      else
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
    const remoteStatus = remote ? remote.status : "deleted";
    const link = remote?.link ?? publication.link;
    if (remoteStatus === publication.remoteStatus && link === publication.link)
      continue;
    changed += 1;
    await prisma.wordPressPublication.update({
      where: { id: publication.id },
      data: {
        remoteStatus,
        link,
        ...(remoteStatus === "future" ? {} : { scheduledAt: null }),
      },
    });
    await prisma.activityEvent.create({
      data: {
        projectId: publication.projectId,
        actorUserId: input.userId,
        kind: "wordpress.synced",
        subjectType: "ContentItem",
        subjectId: publication.contentItemId,
        summary: `WordPress status changed: ${publication.remoteStatus} → ${remoteStatus}`,
        metadata: {
          siteUrl: publication.siteUrl,
          remotePostId: publication.remotePostId,
          from: publication.remoteStatus,
          to: remoteStatus,
        },
      },
    });
    if (remoteStatus === "publish") {
      const item = await prisma.contentItem.findUnique({
        where: { id: publication.contentItemId },
        select: { status: true },
      });
      const status = WorkflowStatusSchema.safeParse(item?.status);
      const next = status.success
        ? workflowStatusAfter(status.data, "publish")
        : null;
      if (status.success && next)
        await changeContentStatus(prisma, {
          userId: input.userId,
          itemId: publication.contentItemId,
          expectedStatus: status.data,
          status: next,
          note: "Published on WordPress (status sync)",
        });
    }
  }
  return { ok: true, value: { checked: publications.length, changed } };
}

/** Imports recent posts or pages from the connected site into the project's
 * knowledge base, so generation can use the existing site as reference. */
export async function importFromWordPress(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    postType: "post" | "page";
    limit: number;
  },
): Promise<
  Result<
    { imported: number; duplicates: number; skipped: number },
    PublishError
  >
> {
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, userId: input.userId },
    select: { id: true },
  });
  if (!project)
    return {
      ok: false,
      error: { code: "NOT_FOUND", message: "This project no longer exists." },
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
  let posts: RemotePost[];
  try {
    posts = await listPosts(connection, input.postType, input.limit);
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
  let imported = 0;
  let duplicates = 0;
  let skipped = 0;
  for (const post of posts) {
    const title = htmlToText(
      post.title?.raw ?? post.title?.rendered ?? "",
    ).slice(0, 180);
    const body = htmlToText(post.content?.rendered ?? "");
    if (!title || body.length < 40) {
      skipped += 1;
      continue;
    }
    const content =
      `# ${title}\n\nSource: ${post.link} (WordPress ${input.postType}, ${post.status})\n\n${body}`.slice(
        0,
        1_000_000,
      );
    try {
      const result = await addKnowledgeDocument(prisma, project.id, {
        title: `WordPress: ${title}`.slice(0, 160),
        mediaType: "text/markdown",
        content,
      });
      if (result.duplicate) duplicates += 1;
      else imported += 1;
    } catch {
      skipped += 1;
    }
  }
  if (imported)
    await prisma.activityEvent.create({
      data: {
        projectId: project.id,
        actorUserId: input.userId,
        kind: "wordpress.imported",
        subjectType: "Project",
        subjectId: project.id,
        summary: `Imported ${imported} WordPress ${input.postType}(s) into knowledge`,
        metadata: {
          siteUrl: connection.siteUrl,
          imported,
          duplicates,
          skipped,
        },
      },
    });
  return { ok: true, value: { imported, duplicates, skipped } };
}
