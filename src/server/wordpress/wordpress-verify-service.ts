import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { getContentTypeDefinition } from "@/domain/content/content-registry";
import { restoreContentVersion } from "@/server/services/content-version-service";

import { getPost } from "./wordpress-client";
import { publishToWordPress } from "./wordpress-publish-service";
import { getWordPressConnection } from "./wordpress-settings";

// Fase 33 (Publishing, Hosting & SEO): after publishing to a test site,
// read the post back and compare its metadata with what WCF sent; and put
// the previous content version back on the same post.

const strip = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&amp;|&#038;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export async function verifyWordPressMetadata(
  prisma: PrismaClient,
  input: { userId: string; itemId: string },
) {
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
    include: { currentVersion: true },
  });
  const publication = item
    ? await prisma.wordPressPublication.findFirst({
        where: { contentItemId: item.id },
        orderBy: { updatedAt: "desc" },
      })
    : null;
  if (!item?.currentVersion || !publication)
    return {
      ok: false as const,
      message: "This content has not been sent to WordPress.",
    };
  const connection = await getWordPressConnection(prisma, input.userId);
  if (!connection?.apiBase)
    return { ok: false as const, message: "Connect WordPress first." };
  const definition = getContentTypeDefinition(item.module, item.type);
  const snapshot = definition?.snapshotSchema.safeParse(
    item.currentVersion.snapshot,
  );
  if (!definition || !snapshot?.success)
    return { ok: false as const, message: "This content cannot be checked." };
  const remote = await getPost(
    connection as typeof connection & { apiBase: string },
    publication.postType as "post" | "page",
    publication.remotePostId,
  );
  const expectedTitle = definition.titleFromSnapshot(snapshot.data as never);
  const seo = snapshot.data as {
    seo?: { metaDescription?: string };
    metaDescription?: string;
  };
  const expectedExcerpt =
    seo.seo?.metaDescription ?? seo.metaDescription ?? null;
  const checks = [
    {
      field: "title",
      expected: expectedTitle,
      actual: strip(remote.title?.raw ?? remote.title?.rendered ?? ""),
    },
    {
      field: "status",
      expected: publication.remoteStatus,
      actual: remote.status,
    },
    ...(expectedExcerpt
      ? [
          {
            field: "excerpt",
            expected: expectedExcerpt,
            actual: strip(
              remote.excerpt?.raw ?? remote.excerpt?.rendered ?? "",
            ),
          },
        ]
      : []),
  ].map((check) => ({
    ...check,
    ok: check.expected.trim() === check.actual.trim(),
  }));
  return {
    ok: true as const,
    link: remote.link,
    checks,
    matches: checks.every((check) => check.ok),
  };
}

// Restore the content version before the current one, then send it to the
// same WordPress post.
export async function revertWordPressPublication(
  prisma: PrismaClient,
  input: { userId: string; itemId: string; mode?: "draft" | "publish" },
) {
  const item = await prisma.contentItem.findFirst({
    where: { id: input.itemId, project: { userId: input.userId } },
  });
  if (!item?.currentVersionId)
    return { ok: false as const, message: "Content not found." };
  const versions = await prisma.contentItemVersion.findMany({
    where: { contentItemId: item.id },
    orderBy: { versionNumber: "desc" },
    take: 2,
  });
  const previous = versions[1];
  if (!previous)
    return { ok: false as const, message: "There is no earlier version." };
  const publication = await prisma.wordPressPublication.findFirst({
    where: { contentItemId: item.id },
    orderBy: { updatedAt: "desc" },
  });
  if (!publication)
    return {
      ok: false as const,
      message: "This content has not been sent to WordPress.",
    };
  const restored = await restoreContentVersion({
    userId: input.userId,
    itemId: item.id,
    versionId: previous.id,
    expectedCurrentVersionId: item.currentVersionId,
  });
  if (!restored.ok)
    return { ok: false as const, message: restored.error.message };
  const published = await publishToWordPress(prisma, {
    userId: input.userId,
    itemId: item.id,
    request: {
      postType: publication.postType,
      mode:
        input.mode ??
        (publication.remoteStatus === "publish" ? "publish" : "draft"),
    },
  });
  if (!published.ok)
    return { ok: false as const, message: published.error.message };
  return {
    ok: true as const,
    restoredVersion: restored.value.versionNumber,
    link: published.value.link,
    remotePostId: publication.remotePostId,
  };
}
