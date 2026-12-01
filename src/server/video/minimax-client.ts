import "server-only";

// MiniMax video generation, V2 API (MiniMax-H3), per platform.minimax.io:
// POST /v2/video_generation → task_id; GET /v2/query/video_generation/{id}
// → status and, when succeeded, a time-limited download URL. Paid per second.

const BASE_URL = "https://api.minimax.io";

export type MiniMaxTask =
  | { state: "running" }
  | { state: "failed"; error: string }
  | { state: "done"; url: string };

async function call(apiKey: string, path: string, init?: RequestInit) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const baseResp = body.base_resp as
    { status_code?: number; status_msg?: string } | undefined;
  if (!response.ok || (baseResp?.status_code ?? 0) !== 0)
    throw new Error(
      `MiniMax: ${baseResp?.status_msg ?? (body.error as { message?: string })?.message ?? `HTTP ${response.status}`}`,
    );
  return body;
}

export async function miniMaxCreate(
  apiKey: string,
  input: {
    model: string;
    prompt: string;
    resolution: string;
    durationSeconds: number;
    ratio: string;
    generateAudio: boolean;
  },
): Promise<string> {
  const body = await call(apiKey, "/v2/video_generation", {
    method: "POST",
    body: JSON.stringify({
      model: input.model,
      content: [{ type: "text", text: input.prompt }],
      resolution: input.resolution,
      duration: input.durationSeconds,
      ratio: input.ratio,
      generate_audio: input.generateAudio,
    }),
  });
  const taskId =
    typeof body.task_id === "string"
      ? body.task_id
      : (body.task as { id?: string } | undefined)?.id;
  if (!taskId) throw new Error("MiniMax did not return a task id.");
  return taskId;
}

export async function miniMaxPoll(
  apiKey: string,
  taskId: string,
): Promise<MiniMaxTask> {
  const body = await call(
    apiKey,
    `/v2/query/video_generation/${encodeURIComponent(taskId)}`,
  );
  const task = (body.task ?? body) as {
    status?: string;
    content?: { url?: string };
    error?: { message?: string; code?: string | number };
  };
  switch (task.status) {
    case "succeeded":
      return task.content?.url
        ? { state: "done", url: task.content.url }
        : { state: "failed", error: "MiniMax finished without a video URL." };
    case "failed":
    case "cancelled":
      return {
        state: "failed",
        error: `MiniMax: ${task.error?.message ?? task.status}`,
      };
    default:
      return { state: "running" };
  }
}

/** A cheap authenticated call to check a key: query an unknown task. */
export async function miniMaxCheckKey(apiKey: string) {
  const response = await fetch(
    `${BASE_URL}/v2/query/video_generation/wcf-key-check`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    },
  );
  return response.status !== 401 && response.status !== 403;
}
