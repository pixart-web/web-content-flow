"use client";

import { useActionState } from "react";

import {
  OBJECTIVE_LABELS,
  strategyObjectives,
} from "@/domain/strategy/strategy-plan";

import type { StrategyFormState } from "./strategy-actions";

type Action = (
  state: StrategyFormState,
  formData: FormData,
) => Promise<StrategyFormState>;

const field =
  "border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm";
const primary =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold";

export function NewStrategyPlanForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className="border-default bg-surface rounded-card mt-6 flex flex-wrap items-end gap-3 border p-4"
    >
      <label className="text-sm font-semibold">
        Objective
        <select className={field} name="objective" defaultValue="AWARENESS">
          {strategyObjectives.map((objective) => (
            <option key={objective} value={objective}>
              {OBJECTIVE_LABELS[objective]}
            </option>
          ))}
        </select>
      </label>
      <button className={primary} disabled={pending}>
        {pending ? "Creating…" : "New plan"}
      </button>
      {state?.error ? (
        <p className="text-danger w-full text-sm" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

export function StrategyPlanEditor({
  action,
  currentVersionId,
  values,
}: {
  action: Action;
  currentVersionId: string;
  values: {
    title: string;
    audienceSummary: string;
    segments: string;
    indicators: string;
    initiatives: string;
    timeline: string;
    risks: string;
  };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const area = (
    name: keyof typeof values,
    label: string,
    hint: string,
    rows = 4,
  ) => (
    <label className="block text-sm font-semibold">
      {label}
      <span className="text-secondary block text-xs font-normal">{hint}</span>
      <textarea
        className={field}
        defaultValue={values[name]}
        name={name}
        rows={rows}
      />
    </label>
  );
  return (
    <form action={formAction} className="space-y-4">
      <input
        name="expectedCurrentVersionId"
        type="hidden"
        value={currentVersionId}
      />
      <label className="block text-sm font-semibold">
        Title
        <input className={field} defaultValue={values.title} name="title" />
      </label>
      {area(
        "audienceSummary",
        "Target audience",
        "Who this plan is for. Required to approve.",
        3,
      )}
      {area("segments", "Audience segments", "One per line.", 3)}
      {area(
        "indicators",
        "Indicators",
        "One per line: metric | target | how it is measured. At least one is required to approve.",
        3,
      )}
      {area("initiatives", "Initiatives", "One per line.", 5)}
      <label className="block text-sm font-semibold">
        Timeline
        <input
          className={field}
          defaultValue={values.timeline}
          name="timeline"
        />
      </label>
      {area("risks", "Risks and assumptions", "One per line.", 3)}
      <div className="flex flex-wrap items-center gap-3">
        <button className={primary} disabled={pending}>
          {pending ? "Saving…" : "Save plan"}
        </button>
        {state?.saved ? (
          <p className="text-secondary text-sm" role="status">
            Saved as version {state.saved}.
          </p>
        ) : null}
        {state?.error ? (
          <p className="text-danger text-sm" role="alert">
            {state.error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
