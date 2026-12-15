import { z } from "zod";

import {
  canTransition,
  type WorkflowStatus,
} from "@/domain/workflow/content-workflow";

// WordPress publishing through the core REST API and an Application Password
// (no plugin on the site). Content goes as a draft, is published, or is
// scheduled; publishing live requires approved content.

const SiteUrlSchema = z
  .string()
  .trim()
  .url("Enter the site address, for example https://example.com.")
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "Use an http or https address.",
  })
  .transform((value) => value.replace(/\/+$/, ""));

export const WordPressConnectionSchema = z.object({
  siteUrl: SiteUrlSchema,
  username: z.string().trim().min(1, "Enter the WordPress username.").max(120),
  // WordPress shows it in groups of four; spaces are accepted as typed.
  applicationPassword: z
    .string()
    .trim()
    .min(16, "Paste the Application Password created in WordPress.")
    .max(200),
});
export type WordPressConnection = z.infer<typeof WordPressConnectionSchema>;

/** Basic authentication is only safe over HTTPS, or on this computer. */
export function isSecureTransport(siteUrl: string) {
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (url.protocol !== "http:") return false;
  const host = url.hostname.toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".localhost") ||
    host.endsWith(".test")
  );
}

/** A REST route on a discovered API base, which is either a path base
 * (`/wp-json/`) or the plain-permalink form (`?rest_route=/`). */
export function apiUrl(
  apiBase: string,
  route: string,
  query: Record<string, string> = {},
) {
  const url = new URL(apiBase);
  const cleanRoute = `/${route.replace(/^\/+/, "")}`;
  if (url.searchParams.has("rest_route")) {
    url.searchParams.set("rest_route", cleanRoute);
  } else {
    url.pathname = `${url.pathname.replace(/\/+$/, "")}${cleanRoute}`;
  }
  for (const [key, value] of Object.entries(query))
    url.searchParams.set(key, value);
  return url.toString();
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Copy text to WordPress HTML: blank lines make paragraphs, single line
 * breaks stay as <br>. Everything is escaped. */
export function textToHtml(text: string) {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replaceAll("\n", "<br>")}</p>`)
    .join("\n");
}

export const POST_TYPES = ["post", "page"] as const;
export const PUBLISH_MODES = ["draft", "publish", "schedule"] as const;
export type PublishMode = (typeof PUBLISH_MODES)[number];

const TermListSchema = z
  .string()
  .trim()
  .max(600)
  .optional()
  .transform((value) => termNames(value ?? ""))
  .refine((names) => names.length <= 10, {
    message: "Use up to 10 categories and 10 tags.",
  })
  .refine((names) => names.every((name) => name.length <= 60), {
    message: "Keep each category or tag under 60 characters.",
  });

export const PublishRequestSchema = z
  .object({
    postType: z.enum(POST_TYPES),
    mode: z.enum(PUBLISH_MODES),
    scheduledAt: z
      .string()
      .datetime({ offset: true, message: "Choose a valid date and time." })
      .optional(),
    categories: TermListSchema,
    tags: TermListSchema,
    featuredAssetId: z.string().trim().min(1).max(64).optional(),
  })
  .superRefine((value, context) => {
    if (value.mode !== "schedule") return;
    if (!value.scheduledAt)
      context.addIssue({
        code: "custom",
        path: ["scheduledAt"],
        message: "Choose when to publish.",
      });
    else if (Date.parse(value.scheduledAt) <= Date.now() + 60_000)
      context.addIssue({
        code: "custom",
        path: ["scheduledAt"],
        message: "Choose a time in the future.",
      });
  })
  .transform(({ scheduledAt, ...value }) => ({
    ...value,
    // Pages have no categories or tags in WordPress core.
    categories: value.postType === "post" ? value.categories : [],
    tags: value.postType === "post" ? value.tags : [],
    ...(value.mode === "schedule" ? { scheduledAt } : {}),
  }));
export type PublishRequest = z.infer<typeof PublishRequestSchema>;

/** Publishing or scheduling live is for approved content only. */
export function canPublishLive(status: WorkflowStatus) {
  return (
    status === "APPROVED" || status === "SCHEDULED" || status === "PUBLISHED"
  );
}

/** The workflow step a successful publication leads to, if any. */
export function workflowStatusAfter(
  status: WorkflowStatus,
  mode: PublishMode,
): WorkflowStatus | null {
  const target =
    mode === "publish" ? "PUBLISHED" : mode === "schedule" ? "SCHEDULED" : null;
  return target && canTransition(status, target) ? target : null;
}

/** WordPress post status for a mode. */
export function wordPressStatus(mode: PublishMode) {
  return mode === "draft" ? "draft" : mode === "publish" ? "publish" : "future";
}

/** "News, Tips ,news" → ["News", "Tips"]: trimmed, de-duplicated (case-blind). */
export function termNames(value: string) {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const raw of value.split(",")) {
    const name = raw.trim().replace(/\s+/g, " ");
    const key = name.toLocaleLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

/** WordPress rendered HTML to plain text with paragraph breaks. Used to
 * import posts as reference material; nothing is rendered back as HTML. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|blockquote|figure|section|tr)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
      if (entity[0] === "#") {
        const code =
          entity[1]?.toLowerCase() === "x"
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : "";
      }
      return ENTITIES[entity.toLowerCase()] ?? match;
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** The WordPress media slug for an asset: stable per file content, so the
 * same image is uploaded once and reused. */
export function mediaSlugFor(sha256: string) {
  return `wcf-${sha256.slice(0, 16)}`;
}
