"use client";

import { useActionState } from "react";

import type { LogoFormState } from "./logo-actions";

// Saves the logo currently shown in the preview (the spec travels in
// hidden fields).
export function SaveLogoButton({
  action,
  spec,
}: {
  action: (state: LogoFormState, formData: FormData) => Promise<LogoFormState>;
  spec: Record<string, string>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      {Object.entries(spec).map(([name, value]) => (
        <input key={name} name={name} type="hidden" value={value} />
      ))}
      <button
        className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold"
        disabled={pending}
      >
        {pending ? "Saving…" : "Save SVG to Assets"}
      </button>
      {state?.saved ? (
        <p className="text-secondary text-sm" role="status">
          Saved. It is checked again below.
        </p>
      ) : null}
      {state?.error ? (
        <p className="text-danger text-sm" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
