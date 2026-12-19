"use client";

import { useActionState, useState } from "react";

import type { ClipPrompt } from "@/domain/video-render/render-prompts";
import {
  estimateMiniMaxCost,
  MINIMAX_MODELS,
  type MiniMaxModel,
  RATIOS,
  type Resolution,
  supportedResolutions,
} from "@/domain/video-render/render-options";

import type { RenderActionState } from "./render-actions";

const field =
  "border-strong bg-surface rounded-control min-h-11 w-full border px-3 text-sm";

export function RenderForm({
  action,
  clips,
  comfyReady,
  comfyNote,
  miniMaxReady,
  defaultModel,
  requestId,
}: {
  action: (
    state: RenderActionState,
    formData: FormData,
  ) => Promise<RenderActionState>;
  clips: ClipPrompt[];
  comfyReady: boolean;
  comfyNote: string;
  miniMaxReady: boolean;
  defaultModel: MiniMaxModel;
  // New on every server render: a double click sends the same id.
  requestId: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [provider, setProvider] = useState<"comfyui" | "minimax">(
    comfyReady || !miniMaxReady ? "comfyui" : "minimax",
  );
  const [clipKey, setClipKey] = useState(clips[0]?.key ?? "");
  const clip = clips.find((entry) => entry.key === clipKey) ?? clips[0];
  const [prompt, setPrompt] = useState(clip?.prompt ?? "");
  const [duration, setDuration] = useState(clip?.durationSeconds ?? 5);
  const [model, setModel] = useState<MiniMaxModel>(defaultModel);
  const [resolution, setResolution] = useState<Resolution>("768P");
  const resolutions = supportedResolutions(model);
  const effectiveResolution = resolutions.includes(resolution)
    ? resolution
    : resolutions[0]!;
  const cost = estimateMiniMaxCost(model, effectiveResolution, duration);
  const [confirmed, setConfirmed] = useState(false);
  const blocked =
    (provider === "comfyui" && !comfyReady) ||
    (provider === "minimax" && (!miniMaxReady || !confirmed));

  return (
    <form action={formAction} className="mt-4 grid gap-4 sm:grid-cols-2">
      <input name="requestId" type="hidden" value={requestId} />
      <input name="label" type="hidden" value={clip?.label ?? "Clip"} />
      <input name="clipKey" type="hidden" value={clip?.key ?? "clip"} />
      <fieldset className="sm:col-span-2">
        <legend className="text-sm font-semibold">Render with</legend>
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              checked={provider === "comfyui"}
              name="provider"
              onChange={() => setProvider("comfyui")}
              type="radio"
              value="comfyui"
            />
            ComfyUI on this computer (free)
          </label>
          <label className="flex items-center gap-2">
            <input
              checked={provider === "minimax"}
              name="provider"
              onChange={() => setProvider("minimax")}
              type="radio"
              value="minimax"
            />
            MiniMax H3 (cloud, paid)
          </label>
        </div>
        <p className="text-secondary mt-1 text-xs">
          {provider === "comfyui"
            ? comfyNote
            : miniMaxReady
              ? "The prompt is sent to MiniMax. You pay MiniMax per second of video."
              : "Add a MiniMax API key in Settings → Video to use it."}
        </p>
      </fieldset>
      <label className="text-sm font-semibold">
        Clip
        <select
          className={`${field} mt-1`}
          onChange={(event) => {
            const next = clips.find(
              (entry) => entry.key === event.target.value,
            );
            setClipKey(event.target.value);
            if (next) {
              setPrompt(next.prompt);
              setDuration(next.durationSeconds);
            }
          }}
          value={clip?.key}
        >
          {clips.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label} · {entry.durationSeconds} s
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-semibold">
          Seconds
          <input
            className={`${field} mt-1`}
            max={15}
            min={4}
            name="durationSeconds"
            onChange={(event) => setDuration(Number(event.target.value))}
            type="number"
            value={duration}
          />
        </label>
        <label className="text-sm font-semibold">
          Format
          <select className={`${field} mt-1`} defaultValue="9:16" name="ratio">
            {RATIOS.map((ratio) => (
              <option key={ratio}>{ratio}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="text-sm font-semibold sm:col-span-2">
        Visual prompt
        <textarea
          className={`${field} mt-1 min-h-28 py-2`}
          maxLength={7000}
          name="prompt"
          onChange={(event) => setPrompt(event.target.value)}
          value={prompt}
        />
      </label>
      {provider === "comfyui" ? (
        <label className="text-sm font-semibold sm:col-span-2">
          Quality
          <select
            className={`${field} mt-1`}
            defaultValue="draft"
            name="quality"
          >
            <option value="draft">
              Draft: lower resolution, 12 steps (about 10–15 min per 4 s on a 32
              GB Mac)
            </option>
            <option value="standard">
              Standard: full resolution, 20 steps (about 1 hour per 4 s on a 32
              GB Mac)
            </option>
          </select>
        </label>
      ) : null}
      {provider === "minimax" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">
              Model
              <select
                className={`${field} mt-1`}
                name="model"
                onChange={(event) => {
                  setModel(event.target.value as MiniMaxModel);
                  setConfirmed(false);
                }}
                value={model}
              >
                {MINIMAX_MODELS.map((entry) => (
                  <option key={entry}>{entry}</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Resolution
              <select
                className={`${field} mt-1`}
                name="resolution"
                onChange={(event) => {
                  setResolution(event.target.value as Resolution);
                  setConfirmed(false);
                }}
                value={effectiveResolution}
              >
                {resolutions.map((entry) => (
                  <option key={entry}>{entry}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="border-default bg-surface-subtle rounded-control border p-3 text-sm">
            <label className="flex items-center gap-2">
              <input name="generateAudio" type="checkbox" />
              Generate sound with the video
            </label>
            <p className="mt-2">
              Estimated cost: <strong>US$ {cost?.toFixed(3) ?? "—"}</strong> for{" "}
              {duration} s.
            </p>
            <label className="mt-2 flex items-start gap-2">
              <input
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                type="checkbox"
              />
              <span>I accept this charge on my MiniMax account.</span>
            </label>
            {confirmed && cost !== null ? (
              <input name="acceptedCostUsd" type="hidden" value={cost} />
            ) : null}
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button
          className="bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-11 px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          disabled={pending || blocked || !clip}
        >
          {pending ? "Starting…" : "Render clip"}
        </button>
        {state ? (
          <p
            className={`text-sm ${state.ok ? "text-success" : "text-error"}`}
            role="status"
          >
            {state.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
