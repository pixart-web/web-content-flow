"use client";

import { useActionState, useState } from "react";

import {
  TRANSFORMATION_HINTS,
  TRANSFORMATION_KINDS,
  TRANSFORMATION_LABELS,
  TRANSFORMATION_LANGUAGES,
  type TransformationKind,
} from "@/domain/transformations/transformations";

import type { TransformActionState } from "./transform-actions";

const field =
  "border-strong bg-surface rounded-control min-h-11 w-full border px-3 text-sm";

export function TransformForm({
  action,
  disabled,
  disabledReason,
}: {
  action: (
    state: TransformActionState,
    formData: FormData,
  ) => Promise<TransformActionState>;
  disabled: boolean;
  disabledReason?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [kind, setKind] = useState<TransformationKind>("REWRITE");

  return (
    <form
      action={formAction}
      className="mt-4 grid gap-4 sm:grid-cols-2"
      // React resets the form after a submission; keep the extra fields in
      // step with the select it puts back to the first option.
      onReset={() => setKind("REWRITE")}
    >
      <div>
        <label className="text-sm font-semibold" htmlFor="transform-kind">
          Transformation
        </label>
        <select
          aria-describedby="transform-hint"
          id="transform-kind"
          className={`${field} mt-1`}
          name="kind"
          onChange={(event) =>
            setKind(event.target.value as TransformationKind)
          }
          value={kind}
        >
          {TRANSFORMATION_KINDS.map((entry) => (
            <option key={entry} value={entry}>
              {TRANSFORMATION_LABELS[entry]}
            </option>
          ))}
        </select>
        <span
          className="text-secondary mt-1 block text-xs font-normal"
          id="transform-hint"
        >
          {TRANSFORMATION_HINTS[kind]}
        </span>
      </div>
      {kind === "TRANSLATE" ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="transform-language">
            Language
          </label>
          <select
            className={`${field} mt-1`}
            defaultValue="pt-PT"
            id="transform-language"
            name="targetLanguage"
          >
            {TRANSFORMATION_LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </select>
        </div>
      ) : kind === "ADAPT_MARKET" ? (
        <label className="text-sm font-semibold">
          Market
          <input
            className={`${field} mt-1`}
            maxLength={80}
            name="market"
            placeholder="For example: Brazil, United Kingdom"
            required
          />
        </label>
      ) : (
        <div aria-hidden="true" />
      )}
      <label className="text-sm font-semibold sm:col-span-2">
        Note for the AI <span className="font-normal">(optional)</span>
        <input
          className={`${field} mt-1`}
          maxLength={500}
          name="note"
          placeholder="For example: warmer tone, keep it formal"
        />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button
          className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          disabled={pending || disabled}
        >
          {pending ? "Queuing…" : "Transform"}
        </button>
        {disabled && disabledReason ? (
          <p className="text-secondary text-sm">{disabledReason}</p>
        ) : null}
        <p
          aria-live="polite"
          className={`text-sm ${state?.ok ? "text-success" : "text-error"}`}
        >
          {state && (!state.ok || disabled) ? state.message : ""}
        </p>
      </div>
    </form>
  );
}
