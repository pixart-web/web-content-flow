import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { currentUser, discoverApiBase, savePost, WordPressError } =
  await import("./wordpress-client");

const connection = {
  siteUrl: "https://example.com",
  username: "editor",
  applicationPassword: "abcd efgh ijkl mnop",
  apiBase: "https://example.com/wp-json/",
};

function json(status: number, body: unknown, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("WordPress client", () => {
  it("discovers the advertised REST base on the same site", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          headers: {
            link: '<https://example.com/index.php?rest_route=/>; rel="https://api.w.org/"',
          },
        }),
      )
      .mockResolvedValueOnce(
        json(200, { namespaces: ["oembed/1.0", "wp/v2"] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(discoverApiBase("https://example.com")).resolves.toBe(
      "https://example.com/index.php?rest_route=/",
    );
  });

  it("ignores a REST base on another host", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(null, {
            headers: {
              link: '<https://evil.test/wp-json/>; rel="https://api.w.org/"',
            },
          }),
        )
        .mockResolvedValueOnce(json(200, { namespaces: ["wp/v2"] })),
    );
    await expect(discoverApiBase("https://example.com")).resolves.toBe(
      "https://example.com/wp-json/",
    );
  });

  it("refuses to send a password over plain http to another computer", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(discoverApiBase("http://example.com")).rejects.toMatchObject({
      code: "INSECURE_TRANSPORT",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("authenticates with the application password without spaces", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        json(200, { id: 1, name: "Editor", roles: ["editor"] }),
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(currentUser(connection)).resolves.toEqual({
      id: 1,
      name: "Editor",
      roles: ["editor"],
    });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://example.com/wp-json/wp/v2/users/me?context=edit");
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from("editor:abcdefghijklmnop").toString("base64")}`,
    );
  });

  it("maps a rejected password to a clear error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(json(401, { code: "incorrect_password" })),
    );
    const error = await currentUser(connection).catch((value) => value);
    expect(error).toBeInstanceOf(WordPressError);
    expect(error.code).toBe("AUTHENTICATION_FAILED");
  });

  it("updates the known post, and recreates it when it was deleted", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(404, { code: "rest_post_invalid_id" }))
      .mockResolvedValueOnce(
        json(201, {
          id: 42,
          status: "draft",
          link: "https://example.com/?p=42",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const post = await savePost(connection, {
      postType: "post",
      remotePostId: 7,
      body: { title: "T", content: "<p>C</p>", status: "draft" },
    });
    expect(post.id).toBe(42);
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://example.com/wp-json/wp/v2/posts/7",
    );
    expect(fetchMock.mock.calls[1]![0]).toBe(
      "https://example.com/wp-json/wp/v2/posts",
    );
  });

  it("strips markup from WordPress error messages", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        json(400, {
          code: "rest_invalid_param",
          message: "<b>Invalid</b> date.",
        }),
      ),
    );
    await expect(
      savePost(connection, {
        postType: "page",
        remotePostId: null,
        body: { title: "T", content: "C", status: "future" },
      }),
    ).rejects.toThrow("WordPress refused the request: Invalid date.");
  });
});
