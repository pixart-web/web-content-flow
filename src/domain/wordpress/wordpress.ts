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

export const PublishRequestSchema = z
  .object({
    postType: z.enum(POST_TYPES),
    mode: z.enum(PUBLISH_MODES),
    scheduledAt: z
      .string()
      .datetime({ offset: true, message: "Choose a valid date and time." })
      .optional(),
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
  .transform((value) =>
    value.mode === "schedule"
      ? value
      : { postType: value.postType, mode: value.mode },
  );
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
