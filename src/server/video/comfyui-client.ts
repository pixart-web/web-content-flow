import "server-only";

import { randomUUID } from "node:crypto";

import {
  type ComfyWorkflow,
  workflowOutputs,
} from "@/domain/video-render/comfy-workflow";

// Local ComfyUI over its HTTP API: POST /prompt, poll /history/{id}, then
// GET /view for the file. Nothing leaves this computer.

const json = async (response: Response) => {
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `ComfyUI answered HTTP ${response.status}${text ? `: ${text.slice(0, 300)}` : ""}`,
    );
  }
  return response.json() as Promise<unknown>;
};

export async function comfyStatus(
  baseUrl: string,
): Promise<
  | { ok: true; device: string | null; version: string | null }
  | { ok: false; error: string }
> {
  try {
    const stats = (await json(
      await fetch(new URL("system_stats", baseUrl), {
        signal: AbortSignal.timeout(3000),
      }),
    )) as {
      system?: { comfyui_version?: string };
      devices?: { name?: string; type?: string }[];
    };
    return {
      ok: true,
      device: stats.devices?.[0]?.name ?? stats.devices?.[0]?.type ?? null,
      version: stats.system?.comfyui_version ?? null,
    };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.name === "TimeoutError"
          ? "ComfyUI did not answer."
          : `ComfyUI is not running at ${baseUrl}.`,
    };
  }
}

export async function comfySubmit(
  baseUrl: string,
  workflow: ComfyWorkflow,
): Promise<string> {
  const body = (await json(
    await fetch(new URL("prompt", baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: workflow, client_id: randomUUID() }),
    }),
  )) as { prompt_id?: string; node_errors?: Record<string, unknown> };
  if (!body.prompt_id) throw new Error("ComfyUI did not accept the workflow.");
  return body.prompt_id;
}

export type ComfyPoll =
  | { state: "running" }
  | { state: "failed"; error: string }
  | {
      state: "done";
      file: { filename: string; subfolder: string; type: string };
    };

export async function comfyPoll(
  baseUrl: string,
  promptId: string,
): Promise<ComfyPoll> {
  const history = (await json(
    await fetch(new URL(`history/${encodeURIComponent(promptId)}`, baseUrl)),
  )) as Record<
    string,
    {
      status?: {
        status_str?: string;
        completed?: boolean;
        messages?: [string, { exception_message?: string }][];
      };
      outputs?: unknown;
    }
  >;
  const entry = history[promptId];
  if (!entry) return { state: "running" };
  if (entry.status?.status_str === "error") {
    const message = entry.status.messages?.find(
      ([kind]) => kind === "execution_error",
    )?.[1].exception_message;
    return {
      state: "failed",
      error: message ? message.slice(0, 500) : "The ComfyUI workflow failed.",
    };
  }
  if (!entry.status?.completed) return { state: "running" };
  const [file] = workflowOutputs(entry);
  return file
    ? { state: "done", file }
    : { state: "failed", error: "The workflow finished without a video file." };
}

export function comfyFile(
  baseUrl: string,
  file: { filename: string; subfolder: string; type: string },
) {
  const url = new URL("view", baseUrl);
  url.searchParams.set("filename", file.filename);
  url.searchParams.set("subfolder", file.subfolder);
  url.searchParams.set("type", file.type);
  return fetch(url);
}
