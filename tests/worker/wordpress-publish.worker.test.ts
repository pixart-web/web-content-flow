import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";
import {
  createOwnProject,
  type OwnProject,
} from "../support/own-project-fixture";

vi.mock("server-only", () => ({}));

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const site = "https://blog.example.com";
const apiBase = `${site}/wp-json/`;

type Call = { url: string; method: string; body: Record<string, unknown> };

// A fake WordPress: remembers posts, answers like wp/v2.
function fakeWordPress() {
  const calls: Call[] = [];
  const posts = new Map<number, { status: string }>();
  let nextId = 40;
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    calls.push({ url, method: init.method ?? "GET", body });
    const match = /\/wp\/v2\/(posts|pages)(?:\/(\d+))?$/.exec(
      new URL(url).pathname,
    );
    if (!match) return new Response("{}", { status: 404 });
    const id = match[2] ? Number(match[2]) : nextId++;
    if (match[2] && !posts.has(id))
      return Response.json({ code: "rest_post_invalid_id" }, { status: 404 });
    if ((init.method ?? "GET") === "GET")
      return Response.json({
        id,
        status: posts.get(id)!.status,
        link: `${site}/?p=${id}`,
      });
    posts.set(id, { status: body.status });
    return Response.json({
      id,
      status: body.status,
      link: `${site}/?p=${id}`,
    });
  });
  return { calls, posts, fetchMock };
}

describe("publishing to WordPress", () => {
  let itemId: string;
  let userId: string;
  let fixture: OwnProject;
  const wp = fakeWordPress();

  beforeAll(async () => {
    vi.stubGlobal("fetch", wp.fetchMock);
    fixture = await createOwnProject(prisma, "wordpress-worker");
    const item = { id: fixture.socialItemId };
    itemId = fixture.socialItemId;
    userId = fixture.userId;
    // Reruns against the same database start from a clean slate.
    await prisma.wordPressPublication.deleteMany({
      where: { contentItemId: item.id },
    });
    await prisma.activityEvent.deleteMany({
      where: {
        kind: { in: ["wordpress.published", "wordpress.synced"] },
        subjectId: item.id,
      },
    });
    await prisma.contentItem.update({
      where: { id: item.id },
      data: { status: "DRAFT" },
    });
    const { saveWordPressConnection } =
      await import("../../src/server/wordpress/wordpress-settings");
    await saveWordPressConnection(prisma, userId, {
      siteUrl: site,
      username: "editor",
      applicationPassword: "abcd efgh ijkl mnop qrst uvwx",
      apiBase,
      userDisplayName: "Editor",
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await fixture.remove();
    await prisma.$disconnect();
  });

  it("refuses to publish live before approval but sends a draft", async () => {
    const { publishToWordPress } =
      await import("../../src/server/wordpress/wordpress-publish-service");
    const refused = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "publish" },
    });
    expect(refused).toMatchObject({
      ok: false,
      error: { code: "NOT_APPROVED" },
    });
    expect(wp.calls).toHaveLength(0);

    const draft = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "draft" },
    });
    expect(draft).toMatchObject({
      ok: true,
      value: { remoteStatus: "draft", workflowStatus: null },
    });
    expect(wp.calls[0]).toMatchObject({
      url: `${apiBase}wp/v2/posts`,
      method: "POST",
      body: { status: "draft" },
    });
    expect(String(wp.calls[0]!.body.content)).toMatch(/^<p>/);
  });

  it("updates the same post when publishing and moves the workflow", async () => {
    await prisma.contentItem.update({
      where: { id: itemId },
      data: { status: "APPROVED" },
    });
    const { publishToWordPress } =
      await import("../../src/server/wordpress/wordpress-publish-service");
    const result = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "publish" },
    });
    expect(result).toMatchObject({
      ok: true,
      value: { remoteStatus: "publish", workflowStatus: "PUBLISHED" },
    });
    expect(wp.calls.at(-1)?.url).toBe(`${apiBase}wp/v2/posts/40`);
    expect(wp.posts.size).toBe(1);

    const [item, publications, activity] = await Promise.all([
      prisma.contentItem.findUniqueOrThrow({ where: { id: itemId } }),
      prisma.wordPressPublication.findMany({
        where: { contentItemId: itemId },
      }),
      prisma.activityEvent.findMany({
        where: { kind: "wordpress.published", subjectId: itemId },
      }),
    ]);
    expect(item.status).toBe("PUBLISHED");
    expect(publications).toHaveLength(1);
    expect(publications[0]).toMatchObject({
      remotePostId: 40,
      remoteStatus: "publish",
      siteUrl: site,
    });
    expect(activity).toHaveLength(2);
  });

  it("schedules a page with a GMT date and recreates a post deleted on the site", async () => {
    const { publishToWordPress } =
      await import("../../src/server/wordpress/wordpress-publish-service");
    const scheduled = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: {
        postType: "page",
        mode: "schedule",
        scheduledAt: "2099-01-02T10:30:00+01:00",
      },
    });
    expect(scheduled).toMatchObject({
      ok: true,
      value: { remoteStatus: "future" },
    });
    expect(wp.calls.at(-1)).toMatchObject({
      url: `${apiBase}wp/v2/pages`,
      body: { status: "future", date_gmt: "2099-01-02T09:30:00" },
    });

    wp.posts.delete(40);
    const republished = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "publish" },
    });
    expect(republished.ok).toBe(true);
    const publication = await prisma.wordPressPublication.findUniqueOrThrow({
      where: {
        contentItemId_siteUrl_postType: {
          contentItemId: itemId,
          siteUrl: site,
          postType: "post",
        },
      },
    });
    expect(publication.remotePostId).not.toBe(40);
  });

  it("pulls remote status changes, including posts deleted on the site", async () => {
    const { syncPublications } =
      await import("../../src/server/wordpress/wordpress-publish-service");
    const page = await prisma.wordPressPublication.findUniqueOrThrow({
      where: {
        contentItemId_siteUrl_postType: {
          contentItemId: itemId,
          siteUrl: site,
          postType: "page",
        },
      },
    });
    wp.posts.set(page.remotePostId, { status: "publish" });
    const post = await prisma.wordPressPublication.findUniqueOrThrow({
      where: {
        contentItemId_siteUrl_postType: {
          contentItemId: itemId,
          siteUrl: site,
          postType: "post",
        },
      },
    });
    wp.posts.delete(post.remotePostId);

    const result = await syncPublications(prisma, { userId, itemId });
    expect(result).toMatchObject({
      ok: true,
      value: { checked: 2, changed: 2 },
    });
    const after = await prisma.wordPressPublication.findMany({
      where: { contentItemId: itemId },
      orderBy: { postType: "asc" },
    });
    expect(after.map((row) => [row.postType, row.remoteStatus])).toEqual([
      ["page", "publish"],
      ["post", "deleted"],
    ]);
    expect(after[0]!.scheduledAt).toBeNull();
    const again = await syncPublications(prisma, { userId, itemId });
    expect(again).toMatchObject({
      ok: true,
      value: { checked: 1, changed: 0 },
    });
    expect(
      await prisma.activityEvent.count({
        where: { kind: "wordpress.synced", subjectId: itemId },
      }),
    ).toBe(2);
  });
});
