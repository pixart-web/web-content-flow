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

// Fase 33 (doc 61): publish to a test site, check the metadata it shows,
// and revert to the previous version on the same post.
const site = "https://staging.example.com";
const apiBase = `${site}/wp-json/`;

type Post = { status: string; title: string; content: string; excerpt: string };

function fakeWordPress() {
  const posts = new Map<number, Post>();
  let nextId = 70;
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    const match = /\/wp\/v2\/(posts|pages)(?:\/(\d+))?$/.exec(
      new URL(url).pathname,
    );
    if (!match) return new Response("{}", { status: 404 });
    const id = match[2] ? Number(match[2]) : nextId++;
    if (match[2] && !posts.has(id))
      return Response.json({ code: "rest_post_invalid_id" }, { status: 404 });
    if ((init.method ?? "GET") !== "GET")
      posts.set(id, {
        status: body.status,
        title: body.title,
        content: body.content,
        excerpt: body.excerpt ?? "",
      });
    const post = posts.get(id)!;
    return Response.json({
      id,
      status: post.status,
      link: `${site}/?p=${id}`,
      title: { raw: post.title, rendered: post.title },
      content: { raw: post.content, rendered: post.content },
      excerpt: { raw: post.excerpt, rendered: `<p>${post.excerpt}</p>` },
    });
  });
  return { posts, fetchMock };
}

describe("publishing to a test site and reverting (fase 33)", () => {
  let fixture: OwnProject;
  const wp = fakeWordPress();

  beforeAll(async () => {
    vi.stubGlobal("fetch", wp.fetchMock);
    fixture = await createOwnProject(prisma, "wordpress-verify");
    const { saveWordPressConnection } =
      await import("../../src/server/wordpress/wordpress-settings");
    await saveWordPressConnection(prisma, fixture.userId, {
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

  it("verifies the metadata and puts the previous version back on the same post", async () => {
    const { publishToWordPress } =
      await import("../../src/server/wordpress/wordpress-publish-service");
    const { verifyWordPressMetadata, revertWordPressPublication } =
      await import("../../src/server/wordpress/wordpress-verify-service");
    const { userId, socialItemId: itemId } = fixture;

    const first = await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "draft" },
    });
    if (!first.ok) throw new Error(JSON.stringify(first.error));
    const v1Title = wp.posts.get(70)!.title;

    const item = await prisma.contentItem.findUniqueOrThrow({
      where: { id: itemId },
      include: { currentVersion: true },
    });
    const snapshot = item.currentVersion!.snapshot as Record<string, unknown>;
    // A second version (the fixture's rows carry no provenance, so it is
    // written the way the fixture writes the first one).
    const v2 = await prisma.contentItemVersion.create({
      data: {
        contentItemId: itemId,
        versionNumber: 2,
        schemaVersion: "1.0",
        snapshot: { ...snapshot, title: "Winter edit: boots for wet streets" },
        source: "MANUAL_EDIT",
        brandProfileVersionId: item.currentVersion!.brandProfileVersionId,
        provenance: snapshot.provenance as never,
      },
    });
    // Restoring needs a valid provenance on the version restored.
    await prisma.contentItemVersion.update({
      where: { id: item.currentVersionId! },
      data: { provenance: snapshot.provenance as never },
    });
    await prisma.contentItem.update({
      where: { id: itemId },
      data: { currentVersionId: v2.id },
    });
    await publishToWordPress(prisma, {
      userId,
      itemId,
      request: { postType: "post", mode: "draft" },
    });
    expect(wp.posts.size).toBe(1);
    expect(wp.posts.get(70)!.title).not.toBe(v1Title);

    const verified = await verifyWordPressMetadata(prisma, { userId, itemId });
    expect(verified).toMatchObject({ ok: true, matches: true });
    if (!verified.ok) throw new Error(verified.message);
    expect(verified.checks.map((c) => c.field)).toContain("title");

    // Someone edits the title on the site: the check sees the difference.
    wp.posts.get(70)!.title = "Edited on the site";
    expect(
      await verifyWordPressMetadata(prisma, { userId, itemId }),
    ).toMatchObject({ ok: true, matches: false });

    const reverted = await revertWordPressPublication(prisma, {
      userId,
      itemId,
    });
    expect(reverted).toMatchObject({ ok: true, remotePostId: 70 });
    expect(wp.posts.size).toBe(1);
    expect(wp.posts.get(70)!.title).toBe(v1Title);
    expect(
      await verifyWordPressMetadata(prisma, { userId, itemId }),
    ).toMatchObject({ ok: true, matches: true });
  });
});
