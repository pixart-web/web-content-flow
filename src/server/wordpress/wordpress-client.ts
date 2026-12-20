import "server-only";

import {
  apiUrl,
  isSecureTransport,
  type WordPressConnection,
} from "@/domain/wordpress/wordpress";

// Minimal client for the WordPress core REST API (wp/v2) with an Application
// Password. No plugin is needed on the site.

export class WordPressError extends Error {
  constructor(
    readonly code:
      | "INSECURE_TRANSPORT"
      | "UNREACHABLE"
      | "NO_REST_API"
      | "AUTHENTICATION_FAILED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "REJECTED",
    message: string,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 20_000;

function authHeader(connection: WordPressConnection) {
  const token = Buffer.from(
    `${connection.username}:${connection.applicationPassword.replaceAll(" ", "")}`,
  ).toString("base64");
  return `Basic ${token}`;
}

function assertSecure(siteUrl: string) {
  if (!isSecureTransport(siteUrl))
    throw new WordPressError(
      "INSECURE_TRANSPORT",
      "Use an https address. Passwords are only sent over plain http to a site on this computer.",
    );
}

async function call(url: string, init: RequestInit = {}) {
  try {
    return await fetch(url, {
      ...init,
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new WordPressError(
      "UNREACHABLE",
      "The WordPress site did not answer. Check the address and that the site is online.",
    );
  }
}

/** The REST API base advertised by the site (`Link: rel="https://api.w.org/"`),
 * falling back to /wp-json/. Works with pretty and plain permalinks. */
export async function discoverApiBase(siteUrl: string) {
  assertSecure(siteUrl);
  const home = await call(siteUrl, { method: "HEAD" });
  const link = home.headers.get("link") ?? "";
  const advertised = /<([^>]+)>;\s*rel="https:\/\/api\.w\.org\/"/.exec(
    link,
  )?.[1];
  const candidates = [advertised, `${siteUrl}/wp-json/`].filter(
    (value): value is string => Boolean(value),
  );
  for (const candidate of candidates) {
    let base: URL;
    try {
      base = new URL(candidate, siteUrl);
    } catch {
      continue;
    }
    // A discovered base must stay on the configured site.
    if (base.origin !== new URL(siteUrl).origin) continue;
    const response = await call(base.toString());
    if (!response.ok) continue;
    const body = (await response.json().catch(() => null)) as {
      namespaces?: unknown;
    } | null;
    if (Array.isArray(body?.namespaces) && body.namespaces.includes("wp/v2"))
      return base.toString();
  }
  throw new WordPressError(
    "NO_REST_API",
    "This address does not expose the WordPress REST API.",
  );
}

async function request<T>(
  connection: WordPressConnection & { apiBase: string },
  method: "GET" | "POST",
  route: string,
  options: {
    query?: Record<string, string>;
    body?: unknown;
    file?: { bytes: Uint8Array; mimeType: string; fileName: string };
  } = {},
): Promise<T> {
  assertSecure(connection.siteUrl);
  const response = await call(
    apiUrl(connection.apiBase, route, options.query),
    {
      method,
      headers: {
        Authorization: authHeader(connection),
        Accept: "application/json",
        ...(options.file
          ? {
              "Content-Type": options.file.mimeType,
              "Content-Disposition": `attachment; filename="${options.file.fileName.replace(/[^\w.-]/g, "_")}"`,
            }
          : options.body === undefined
            ? {}
            : { "Content-Type": "application/json" }),
      },
      ...(options.file
        ? { body: Buffer.from(options.file.bytes) }
        : options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
    },
  );
  const payload = (await response.json().catch(() => null)) as {
    code?: string;
    message?: string;
  } | null;
  if (response.ok) return payload as T;
  if (response.status === 401)
    throw new WordPressError(
      "AUTHENTICATION_FAILED",
      "WordPress rejected the username or the Application Password.",
    );
  if (response.status === 403)
    throw new WordPressError(
      "FORBIDDEN",
      "This WordPress user cannot do that. Use an Editor or Administrator account.",
    );
  if (response.status === 404)
    throw new WordPressError("NOT_FOUND", "WordPress could not find it.");
  // WordPress messages are short, but they come from another system.
  const detail =
    typeof payload?.message === "string"
      ? payload.message.replace(/<[^>]*>/g, "").slice(0, 200)
      : `HTTP ${response.status}`;
  throw new WordPressError(
    "REJECTED",
    `WordPress refused the request: ${detail}`,
  );
}

export type WordPressUser = { id: number; name: string; roles: string[] };

export async function currentUser(
  connection: WordPressConnection & { apiBase: string },
) {
  const user = await request<{ id: number; name: string; roles?: string[] }>(
    connection,
    "GET",
    "/wp/v2/users/me",
    { query: { context: "edit" } },
  );
  return { id: user.id, name: user.name, roles: user.roles ?? [] };
}

export type WordPressPost = {
  id: number;
  status: string;
  link: string;
  date_gmt?: string | null;
};

export async function savePost(
  connection: WordPressConnection & { apiBase: string },
  input: {
    postType: "post" | "page";
    remotePostId: number | null;
    body: {
      title: string;
      content: string;
      excerpt?: string;
      status: "draft" | "publish" | "future";
      date_gmt?: string;
      categories?: number[];
      tags?: number[];
      featured_media?: number;
    };
  },
): Promise<WordPressPost> {
  const collection = input.postType === "page" ? "pages" : "posts";
  if (input.remotePostId !== null) {
    try {
      return await request<WordPressPost>(
        connection,
        "POST",
        `/wp/v2/${collection}/${input.remotePostId}`,
        { body: input.body },
      );
    } catch (error) {
      // Deleted on the site (or trashed and purged): publish it anew.
      if (!(error instanceof WordPressError && error.code === "NOT_FOUND"))
        throw error;
    }
  }
  return request<WordPressPost>(connection, "POST", `/wp/v2/${collection}`, {
    body: input.body,
  });
}

type Connected = WordPressConnection & { apiBase: string };
type Term = { id: number; name: string };

const decode = (value: string) =>
  value
    .replaceAll("&amp;", "&")
    .replaceAll("&#038;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'");

/** Category or tag ids for names, creating the missing ones. Matching is
 * case-blind on the name WordPress shows. */
export async function ensureTerms(
  connection: Connected,
  taxonomy: "categories" | "tags",
  names: string[],
) {
  const ids: number[] = [];
  for (const name of names) {
    const find = async () => {
      const found = await request<Term[]>(
        connection,
        "GET",
        `/wp/v2/${taxonomy}`,
        { query: { search: name, per_page: "50", _fields: "id,name" } },
      );
      return found.find(
        (term) =>
          decode(term.name).toLocaleLowerCase() === name.toLocaleLowerCase(),
      );
    };
    let term = await find();
    if (!term) {
      try {
        term = await request<Term>(connection, "POST", `/wp/v2/${taxonomy}`, {
          body: { name },
        });
      } catch (error) {
        // Created meanwhile, or the name differs only in case or accents.
        term = await find();
        if (!term) throw error;
      }
    }
    ids.push(term.id);
  }
  return ids;
}

/** Uploads an image once (found again by its slug) and keeps its ALT text. */
export async function ensureMedia(
  connection: Connected,
  input: {
    slug: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
    altText: string | null;
    title: string;
  },
) {
  const existing = await request<{ id: number; alt_text?: string }[]>(
    connection,
    "GET",
    "/wp/v2/media",
    { query: { slug: input.slug, _fields: "id,alt_text" } },
  );
  let id = existing[0]?.id;
  if (!id) {
    const extension = input.fileName.split(".").pop() ?? "bin";
    const created = await request<{ id: number }>(
      connection,
      "POST",
      "/wp/v2/media",
      {
        file: {
          bytes: input.bytes,
          mimeType: input.mimeType,
          fileName: `${input.slug}.${extension}`,
        },
      },
    );
    id = created.id;
  }
  if (!existing[0] || (existing[0].alt_text ?? "") !== (input.altText ?? ""))
    await request(connection, "POST", `/wp/v2/media/${id}`, {
      body: {
        slug: input.slug,
        title: input.title,
        alt_text: input.altText ?? "",
      },
    });
  return id;
}

export type RemotePost = {
  id: number;
  status: string;
  link: string;
  date_gmt?: string | null;
  modified_gmt?: string | null;
  title?: { rendered?: string; raw?: string };
  content?: { rendered?: string; raw?: string };
  excerpt?: { rendered?: string; raw?: string };
  categories?: number[];
  tags?: number[];
  featured_media?: number;
};

export async function getPost(
  connection: Connected,
  postType: "post" | "page",
  id: number,
) {
  return request<RemotePost>(
    connection,
    "GET",
    `/wp/v2/${postType === "page" ? "pages" : "posts"}/${id}`,
    { query: { context: "edit" } },
  );
}

/** Recent posts or pages of any status, newest first. */
export async function listPosts(
  connection: Connected,
  postType: "post" | "page",
  perPage = 20,
) {
  return request<RemotePost[]>(
    connection,
    "GET",
    `/wp/v2/${postType === "page" ? "pages" : "posts"}`,
    {
      query: {
        context: "edit",
        per_page: String(Math.min(Math.max(perPage, 1), 50)),
        status: "publish,future,draft,pending,private",
        orderby: "modified",
        order: "desc",
      },
    },
  );
}
