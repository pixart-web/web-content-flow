"use client";

import { useActionState, useState } from "react";

import type { WordPressActionState } from "./wordpress-actions";

const field =
  "border-strong bg-surface rounded-control min-h-11 w-full border px-3 text-sm";
const button =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60";

function Message({ state }: { state: WordPressActionState }) {
  return (
    <p
      aria-live="polite"
      className={`text-sm ${state?.ok ? "text-success" : "text-error"}`}
    >
      {state?.message ?? ""}
      {state?.link ? (
        <>
          {" "}
          <a
            className="text-link underline underline-offset-2"
            href={state.link}
            rel="noreferrer"
            target="_blank"
          >
            Open on the site
          </a>
        </>
      ) : null}
    </p>
  );
}

export function WordPressConnectForm({
  action,
  siteUrl,
  username,
}: {
  action: (
    state: WordPressActionState,
    formData: FormData,
  ) => Promise<WordPressActionState>;
  siteUrl?: string;
  username?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 grid gap-4">
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-site">
          Site address
        </label>
        <input
          autoComplete="url"
          className={`${field} mt-1`}
          defaultValue={siteUrl}
          id="wp-site"
          name="siteUrl"
          placeholder="https://example.com"
          required
          type="url"
        />
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-user">
          WordPress username
        </label>
        <input
          autoComplete="username"
          className={`${field} mt-1`}
          defaultValue={username}
          id="wp-user"
          name="username"
          required
        />
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-password">
          Application Password
        </label>
        <input
          aria-describedby="wp-password-hint"
          autoComplete="off"
          className={`${field} mt-1`}
          id="wp-password"
          name="applicationPassword"
          required
          type="password"
        />
        <p className="text-secondary mt-1 text-xs" id="wp-password-hint">
          In WordPress: Users → Profile → Application Passwords. It is not your
          login password and you can revoke it there at any time.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} disabled={pending}>
          {pending ? "Checking…" : "Connect and test"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

export function WordPressPublishForm({
  action,
  approved,
  images = [],
}: {
  action: (
    state: WordPressActionState,
    formData: FormData,
  ) => Promise<WordPressActionState>;
  approved: boolean;
  images?: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [mode, setMode] = useState<"draft" | "publish" | "schedule">("draft");
  const [postType, setPostType] = useState<"post" | "page">("post");
  const [scheduledAt, setScheduledAt] = useState("");
  return (
    <form
      action={formAction}
      className="mt-4 grid gap-4 sm:grid-cols-2"
      onReset={() => {
        setMode("draft");
        setPostType("post");
        setScheduledAt("");
      }}
    >
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-post-type">
          Publish as
        </label>
        <select
          className={`${field} mt-1`}
          id="wp-post-type"
          name="postType"
          onChange={(event) =>
            setPostType(event.target.value === "page" ? "page" : "post")
          }
          value={postType}
        >
          <option value="post">Post</option>
          <option value="page">Page</option>
        </select>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">When</legend>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          {(
            [
              ["draft", "Draft"],
              ["publish", "Publish now"],
              ["schedule", "Schedule"],
            ] as const
          ).map(([value, label]) => (
            <label className="flex items-center gap-2" key={value}>
              <input
                checked={mode === value}
                disabled={value !== "draft" && !approved}
                name="mode"
                onChange={() => setMode(value)}
                type="radio"
                value={value}
              />
              {label}
            </label>
          ))}
        </div>
        {!approved ? (
          <p className="text-secondary mt-1 text-xs">
            Approve this content to publish or schedule it. Drafts are always
            allowed.
          </p>
        ) : null}
      </fieldset>
      {mode === "schedule" ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="wp-when">
            Date and time
          </label>
          <input
            className={`${field} mt-1`}
            id="wp-when"
            onChange={(event) =>
              setScheduledAt(
                event.target.value
                  ? new Date(event.target.value).toISOString()
                  : "",
              )
            }
            required
            type="datetime-local"
          />
          <input name="scheduledAt" type="hidden" value={scheduledAt} />
        </div>
      ) : null}
      {postType === "post" ? (
        <>
          <div>
            <label className="text-sm font-semibold" htmlFor="wp-categories">
              Categories
            </label>
            <input
              className={`${field} mt-1`}
              id="wp-categories"
              name="categories"
              placeholder="News, Guides"
            />
          </div>
          <div>
            <label className="text-sm font-semibold" htmlFor="wp-tags">
              Tags
            </label>
            <input
              className={`${field} mt-1`}
              id="wp-tags"
              name="tags"
              placeholder="Comma separated"
            />
          </div>
        </>
      ) : null}
      {images.length ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="wp-featured">
            Featured image
          </label>
          <select
            className={`${field} mt-1`}
            defaultValue=""
            id="wp-featured"
            name="featuredAssetId"
          >
            <option value="">None</option>
            {images.map((image) => (
              <option key={image.id} value={image.id}>
                {image.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button className={button} disabled={pending}>
          {pending
            ? "Sending…"
            : mode === "draft"
              ? "Send as draft"
              : mode === "publish"
                ? "Publish now"
                : "Schedule"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}

/** Re-reads this item's posts from WordPress. */
export function WordPressSyncForm({
  action,
}: {
  action: (state: WordPressActionState) => Promise<WordPressActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className="mt-2 flex flex-wrap items-center gap-3"
    >
      <button
        className="text-link min-h-11 text-sm font-semibold underline underline-offset-2"
        disabled={pending}
      >
        {pending ? "Checking…" : "Refresh status from WordPress"}
      </button>
      <Message state={state} />
    </form>
  );
}

/** Imports recent posts or pages into the project's knowledge. */
export function WordPressImportForm({
  action,
  siteUrl,
}: {
  action: (
    state: WordPressActionState,
    formData: FormData,
  ) => Promise<WordPressActionState>;
  siteUrl: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className="border-default bg-surface rounded-card mt-6 grid gap-4 border p-4 sm:grid-cols-3"
    >
      <p className="text-secondary text-sm sm:col-span-3">
        <strong className="text-primary">Import from WordPress.</strong> Adds
        the text of recent posts or pages from {siteUrl} as documents, so new
        content can follow what the site already says.
      </p>
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-import-type">
          What
        </label>
        <select
          className={`${field} mt-1`}
          defaultValue="post"
          id="wp-import-type"
          name="postType"
        >
          <option value="post">Posts</option>
          <option value="page">Pages</option>
        </select>
      </div>
      <div>
        <label className="text-sm font-semibold" htmlFor="wp-import-limit">
          How many (newest first)
        </label>
        <input
          className={`${field} mt-1`}
          defaultValue={20}
          id="wp-import-limit"
          max={50}
          min={1}
          name="limit"
          type="number"
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <button className={button} disabled={pending}>
          {pending ? "Importing…" : "Import"}
        </button>
      </div>
      <div className="sm:col-span-3">
        <Message state={state} />
      </div>
    </form>
  );
}
