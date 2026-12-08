"use client";

import { useActionState, useState } from "react";

import type { KnowledgeFormState } from "./knowledge-actions";

export function KnowledgeForm({
  action,
  extractUrl,
}: {
  action: (
    state: KnowledgeFormState,
    formData: FormData,
  ) => Promise<KnowledgeFormState>;
  extractUrl?: string;
}) {
  const [reading, setReading] = useState<string>();
  const [state, formAction, pending] = useActionState(action, {});
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [mediaType, setMediaType] = useState("text/plain");
  return (
    <form
      action={formAction}
      className="border-default bg-surface rounded-panel mt-6 space-y-4 border p-6"
    >
      <h2 className="font-display text-xl font-semibold">Add a document</h2>
      <label className="block text-sm font-semibold">
        File: text, Markdown, PDF or Word (.docx)
        <input
          className="mt-1 block w-full max-w-full min-w-0 text-sm"
          type="file"
          accept=".txt,.md,.pdf,.docx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const name = file.name.replace(/\.(txt|md|pdf|docx)$/i, "");
            if (/\.(pdf|docx)$/i.test(file.name) && extractUrl) {
              setReading(`Reading ${file.name}…`);
              const body = new FormData();
              body.append("file", file);
              const response = await fetch(extractUrl, {
                method: "POST",
                body,
              }).catch(() => null);
              const result = (await response?.json().catch(() => null)) as {
                text?: string;
                error?: string;
                truncated?: boolean;
              } | null;
              if (!response?.ok || !result?.text) {
                setReading(result?.error ?? "The file could not be read.");
                return;
              }
              setContent(result.text);
              setTitle((current) => current || name);
              setMediaType("text/plain");
              setReading(
                result.truncated
                  ? "Text extracted and shortened to 2 MB. Review it below."
                  : "Text extracted. Review it below before adding.",
              );
              return;
            }
            setReading(undefined);
            setContent(await file.text());
            setTitle((current) => current || name);
            setMediaType(
              file.name.toLowerCase().endsWith(".md")
                ? "text/markdown"
                : "text/plain",
            );
          }}
        />
      </label>
      <p aria-live="polite" className="text-secondary text-sm">
        {reading ?? ""}
      </p>
      <label className="block text-sm font-semibold">
        Title
        <input
          className="border-default rounded-control mt-1 block min-h-11 w-full border px-3"
          name="title"
          required
          maxLength={160}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
      </label>
      <label className="block text-sm font-semibold">
        Content
        <textarea
          className="border-default rounded-control mt-1 block min-h-40 w-full border p-3 font-normal"
          name="content"
          required
          value={content}
          onChange={(event) => setContent(event.target.value)}
        />
      </label>
      <input type="hidden" name="mediaType" value={mediaType} />
      <button
        className="rounded-control min-h-11 bg-[var(--color-action-primary,#4f46e5)] px-4 text-sm font-semibold text-white disabled:opacity-50"
        disabled={pending}
        type="submit"
      >
        {pending ? "Adding…" : "Add document"}
      </button>
      {state.message ? (
        <p className="text-sm" role={state.ok ? "status" : "alert"}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
