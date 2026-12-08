import { describe, expect, it } from "vitest";

import {
  PublishRequestSchema,
  WordPressConnectionSchema,
  apiUrl,
  isSecureTransport,
  textToHtml,
  workflowStatusAfter,
} from "./wordpress";

describe("WordPress connection", () => {
  it("normalises the site URL and requires an application password", () => {
    expect(
      WordPressConnectionSchema.parse({
        siteUrl: " https://example.com/blog/ ",
        username: "editor",
        applicationPassword: "abcd efgh ijkl mnop qrst uvwx",
      }),
    ).toEqual({
      siteUrl: "https://example.com/blog",
      username: "editor",
      applicationPassword: "abcd efgh ijkl mnop qrst uvwx",
    });
    expect(
      WordPressConnectionSchema.safeParse({
        siteUrl: "ftp://example.com",
        username: "editor",
        applicationPassword: "x".repeat(24),
      }).success,
    ).toBe(false);
  });

  it("sends credentials over plain HTTP only to this computer", () => {
    expect(isSecureTransport("https://example.com")).toBe(true);
    expect(isSecureTransport("http://127.0.0.1:8097")).toBe(true);
    expect(isSecureTransport("http://localhost:8080")).toBe(true);
    expect(isSecureTransport("http://shop.localhost")).toBe(true);
    expect(isSecureTransport("http://site.test")).toBe(true);
    expect(isSecureTransport("http://example.com")).toBe(false);
    expect(isSecureTransport("http://192.168.1.10")).toBe(false);
  });

  it("builds REST URLs for pretty and plain permalink bases", () => {
    expect(apiUrl("https://example.com/wp-json/", "/wp/v2/posts")).toBe(
      "https://example.com/wp-json/wp/v2/posts",
    );
    expect(
      apiUrl("http://127.0.0.1:8097/index.php?rest_route=/", "/wp/v2/posts", {
        context: "edit",
      }),
    ).toBe(
      "http://127.0.0.1:8097/index.php?rest_route=%2Fwp%2Fv2%2Fposts&context=edit",
    );
  });
});

describe("WordPress content", () => {
  it("turns copy text into escaped paragraphs", () => {
    expect(textToHtml("Hello <world> & you\nline two\n\nSecond")).toBe(
      "<p>Hello &lt;world&gt; &amp; you<br>line two</p>\n<p>Second</p>",
    );
  });
});

describe("publish requests", () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();

  it("accepts a draft, a publication and a future schedule", () => {
    expect(
      PublishRequestSchema.parse({ postType: "post", mode: "draft" }),
    ).toEqual({ postType: "post", mode: "draft", categories: [], tags: [] });
    expect(
      PublishRequestSchema.parse({
        postType: "page",
        mode: "schedule",
        scheduledAt: future,
      }).mode,
    ).toBe("schedule");
  });

  it("rejects a schedule without a future date", () => {
    expect(
      PublishRequestSchema.safeParse({ postType: "post", mode: "schedule" })
        .success,
    ).toBe(false);
    expect(
      PublishRequestSchema.safeParse({
        postType: "post",
        mode: "schedule",
        scheduledAt: "2020-01-01T10:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("moves approved content forward in the workflow, never backwards", () => {
    expect(workflowStatusAfter("APPROVED", "publish")).toBe("PUBLISHED");
    expect(workflowStatusAfter("APPROVED", "schedule")).toBe("SCHEDULED");
    expect(workflowStatusAfter("SCHEDULED", "publish")).toBe("PUBLISHED");
    expect(workflowStatusAfter("DRAFT", "publish")).toBeNull();
    expect(workflowStatusAfter("APPROVED", "draft")).toBeNull();
    expect(workflowStatusAfter("PUBLISHED", "schedule")).toBeNull();
  });
});

describe("WordPress part 2 helpers", () => {
  it("parses category and tag lists", async () => {
    const { termNames, PublishRequestSchema } = await import("./wordpress");
    expect(termNames(" News, tips ,news,, Tips ")).toEqual(["News", "tips"]);
    const post = PublishRequestSchema.parse({
      postType: "post",
      mode: "draft",
      categories: "News, Guides",
      tags: "shoes",
    });
    expect(post.categories).toEqual(["News", "Guides"]);
    expect(post.tags).toEqual(["shoes"]);
    const page = PublishRequestSchema.parse({
      postType: "page",
      mode: "draft",
      categories: "News",
    });
    expect(page.categories).toEqual([]);
    expect(
      PublishRequestSchema.safeParse({
        postType: "post",
        mode: "draft",
        tags: Array.from({ length: 11 }, (_, i) => `t${i}`).join(","),
      }).success,
    ).toBe(false);
  });

  it("turns rendered HTML into plain text", async () => {
    const { htmlToText } = await import("./wordpress");
    expect(
      htmlToText(
        "<p>Hello&nbsp;<strong>world</strong> &amp; more&#8230;</p><script>x()</script><ul><li>One</li><li>Two</li></ul>",
      ),
    ).toBe("Hello world & more…\n\n- One\n\n- Two");
  });

  it("derives a stable media slug", async () => {
    const { mediaSlugFor } = await import("./wordpress");
    expect(mediaSlugFor("abcdef0123456789ffff")).toBe("wcf-abcdef0123456789");
  });
});
