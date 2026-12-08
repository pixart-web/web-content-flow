"use client";

import { useActionState } from "react";

export type FormState = { ok: boolean; message: string } | null;

export const fieldClass =
  "border-strong bg-surface rounded-control min-h-11 w-full border px-3 text-sm";
export const textareaClass =
  "border-strong bg-surface rounded-control w-full border px-3 py-2 text-sm";
export const primaryButtonClass =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButtonClass =
  "border-strong rounded-control min-h-11 border px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60";

/** A form bound to a server action that returns `{ ok, message }`, with a
 * pending submit button and a polite live message. */
export function ActionForm({
  action,
  children,
  submitLabel,
  pendingLabel = "Saving…",
  className = "grid gap-4",
  secondary = false,
  resetOnSuccess = false,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  children?: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  className?: string;
  secondary?: boolean;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    async (
      previous: (FormState & { round?: number }) | null,
      formData: FormData,
    ) => {
      const next = await action(previous, formData);
      return next ? { ...next, round: (previous?.round ?? 0) + 1 } : next;
    },
    null,
  );
  return (
    <form
      action={formAction}
      className={className}
      key={resetOnSuccess && state?.ok ? `done-${state.round}` : undefined}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button
          className={secondary ? secondaryButtonClass : primaryButtonClass}
          disabled={pending}
        >
          {pending ? pendingLabel : submitLabel}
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

export function Field({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="text-sm font-semibold" htmlFor={id}>
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {hint ? (
        <p className="text-secondary mt-1 text-xs" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
