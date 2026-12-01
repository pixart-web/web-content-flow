"use client";

import { useActionState } from "react";

import { MINIMAX_MODELS } from "@/domain/video-render/render-options";

import type { RenderActionState } from "./render-actions";

const field =
  "border-strong bg-surface rounded-control min-h-11 w-full border px-3 text-sm";
const button =
  "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold disabled:opacity-60";

function Status({ state }: { state: RenderActionState }) {
  return state ? (
    <p
      className={`text-sm ${state.ok ? "text-success" : "text-error"}`}
      role="status"
    >
      {state.message}
    </p>
  ) : null;
}

export function ComfySettingsForm({
  action,
  baseUrl,
  workflowName,
  custom,
  starter,
}: {
  action: (s: RenderActionState, f: FormData) => Promise<RenderActionState>;
  baseUrl: string;
  workflowName: string;
  custom: boolean;
  starter: "wan22" | "ltxv";
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 space-y-4">
      <label className="block text-sm font-semibold">
        ComfyUI address
        <input
          className={`${field} mt-1`}
          defaultValue={baseUrl}
          name="baseUrl"
          type="url"
        />
      </label>
      <p className="text-sm">
        Workflow in use: <strong>{workflowName}</strong>
      </p>
      <label className="block text-sm font-semibold">
        Starter workflow (used when no custom workflow is saved)
        <select
          className={`${field} mt-1`}
          defaultValue={starter}
          name="starter"
        >
          <option value="wan22">
            Wan 2.2 TI2V 5B · Apache-2.0 (recommended)
          </option>
          <option value="ltxv">LTX-Video 2B 0.9.5 · Open RAIL-M</option>
        </select>
      </label>
      <label className="block text-sm font-semibold">
        Workflow name
        <input
          className={`${field} mt-1`}
          name="workflowName"
          placeholder="e.g. Wan 2.2 text to video"
        />
      </label>
      <label className="block text-sm font-semibold">
        Replace the workflow (paste ComfyUI’s Workflow → Export (API) JSON)
        <textarea
          className={`${field} mt-1 min-h-40 py-2 font-mono text-xs`}
          name="workflowJson"
          placeholder='{"3": {"class_type": "CLIPTextEncode", "inputs": {"text": "{{prompt}}", ...}}}'
          spellCheck={false}
        />
      </label>
      <p className="text-secondary text-xs">
        Placeholders filled for each clip: {"{{prompt}}"},{" "}
        {"{{negative_prompt}}"}, {"{{seed}}"}, {"{{width}}"}, {"{{height}}"},{" "}
        {"{{frames}}"}, {"{{fps}}"}. Without {"{{prompt}}"} the positive
        CLIPTextEncode node gets the prompt.
      </p>
      {custom ? (
        <label className="flex items-center gap-2 text-sm">
          <input name="reset" type="checkbox" />
          Go back to the LTX-Video starter workflow
        </label>
      ) : null}
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>
          Save
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function MiniMaxSettingsForm({
  action,
  model,
  keyHint,
}: {
  action: (s: RenderActionState, f: FormData) => Promise<RenderActionState>;
  model: string;
  keyHint: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 space-y-4">
      <label className="block text-sm font-semibold">
        API key {keyHint ? `(saved: ${keyHint})` : ""}
        <input
          autoComplete="off"
          className={`${field} mt-1`}
          name="apiKey"
          placeholder={
            keyHint ? "Leave empty to keep it" : "Paste your MiniMax API key"
          }
          type="password"
        />
      </label>
      <label className="block text-sm font-semibold">
        Default model
        <select className={`${field} mt-1`} defaultValue={model} name="model">
          {MINIMAX_MODELS.map((entry) => (
            <option key={entry}>{entry}</option>
          ))}
        </select>
      </label>
      {keyHint ? (
        <label className="flex items-center gap-2 text-sm">
          <input name="removeKey" type="checkbox" />
          Remove the saved key
        </label>
      ) : null}
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>
          Save
        </button>
        <Status state={state} />
      </div>
    </form>
  );
}
