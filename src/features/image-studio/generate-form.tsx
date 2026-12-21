"use client";

import { useActionState } from "react";

import type { GenerateState } from "./generate-actions";

const field =
  "border-strong bg-surface rounded-control mt-1 w-full border px-3 py-2 text-sm";

export function GenerateImageForm({
  action,
  defaults,
}: {
  action: (state: GenerateState, formData: FormData) => Promise<GenerateState>;
  defaults: { prompt: string; size: string; steps: number; seed: string };
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className="border-default bg-surface rounded-card mt-6 grid gap-3 border p-4 sm:grid-cols-4"
    >
      <label className="text-sm font-semibold sm:col-span-4">
        Prompt
        <textarea
          className={field}
          defaultValue={defaults.prompt}
          maxLength={2000}
          name="prompt"
          rows={3}
        />
      </label>
      <label className="text-sm font-semibold">
        Size
        <select className={field} defaultValue={defaults.size} name="size">
          <option value="square">Square 1024</option>
          <option value="portrait">Portrait 832×1216</option>
          <option value="landscape">Landscape 1216×832</option>
          <option value="small">Draft 512</option>
        </select>
      </label>
      <label className="text-sm font-semibold">
        Steps
        <input
          className={field}
          defaultValue={defaults.steps}
          max={12}
          min={1}
          name="steps"
          type="number"
        />
      </label>
      <label className="text-sm font-semibold">
        Seed
        <input
          className={field}
          defaultValue={defaults.seed}
          name="seed"
          placeholder="Random"
        />
      </label>
      <div className="flex items-end">
        <button
          className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 w-full px-4 text-sm font-semibold"
          disabled={pending}
        >
          {pending ? "Generating… (about a minute)" : "Generate"}
        </button>
      </div>
      {state?.error ? (
        <p className="text-danger text-sm sm:col-span-4" role="alert">
          {state.error}
        </p>
      ) : null}
      {state?.assetId ? (
        <p className="text-secondary text-sm sm:col-span-4" role="status">
          Done. It is first in the history below and in Assets.
        </p>
      ) : null}
    </form>
  );
}
