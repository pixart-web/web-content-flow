"use client";

import { useActionState } from "react";

import type { RenderActionState } from "./render-actions";

export function AssembleForm({
  action,
  ready,
  note,
  audio,
  requestId,
}: {
  action: (
    state: RenderActionState,
    formData: FormData,
  ) => Promise<RenderActionState>;
  ready: boolean;
  note: string;
  audio: { id: string; name: string }[];
  requestId: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      aria-labelledby="assemble-heading"
      className="border-default rounded-card mt-6 grid gap-3 border p-4"
    >
      <input name="requestId" type="hidden" value={requestId} />
      <h3 className="font-semibold" id="assemble-heading">
        Final video
      </h3>
      <p className="text-secondary text-sm">{note}</p>
      <label className="flex items-center gap-2 text-sm">
        <input defaultChecked name="subtitles" type="checkbox" />
        Add subtitles from the script
      </label>
      {audio.length ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="assemble-audio">
            Background music (from Assets)
          </label>
          <select
            className="border-strong bg-surface rounded-control mt-1 min-h-11 w-full border px-3 text-sm"
            defaultValue=""
            id="assemble-audio"
            name="audioAssetId"
          >
            <option value="">None</option>
            {audio.map((file) => (
              <option key={file.id} value={file.id}>
                {file.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="bg-action-primary text-inverse rounded-control min-h-11 px-4 text-sm font-semibold disabled:opacity-60"
          disabled={pending || !ready}
        >
          {pending ? "Starting…" : "Assemble final video"}
        </button>
        <p
          aria-live="polite"
          className={`text-sm ${state?.ok ? "text-success" : "text-error"}`}
        >
          {state?.message ?? ""}
        </p>
      </div>
    </form>
  );
}
