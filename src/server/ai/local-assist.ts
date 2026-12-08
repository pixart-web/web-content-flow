import "server-only";

import { getServerEnv } from "@/lib/env/server";

/** Small, optional helper calls to the local model (ALT text, short
 * suggestions). Returns null when real local generation is not configured, so
 * every caller keeps a deterministic fallback and nothing leaves the machine. */
export function localAssistAvailable() {
  const env = getServerEnv();
  return Boolean(
    env.AI_REAL_GENERATION_ENABLED &&
    env.AI_PROVIDER_DEFAULT === "LOCAL" &&
    env.AI_OLLAMA_BASE_URL &&
    env.AI_OLLAMA_MODEL,
  );
}

export async function localAssist(input: {
  system: string;
  user: string;
  images?: string[];
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string | null> {
  if (!localAssistAvailable()) return null;
  const env = getServerEnv();
  try {
    const response = await fetch(
      new URL("/api/chat", env.AI_OLLAMA_BASE_URL!).toString(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(input.timeoutMs ?? 90_000),
        body: JSON.stringify({
          model: env.AI_OLLAMA_MODEL,
          stream: false,
          think: false,
          options: {
            temperature: 0.2,
            num_predict: input.maxTokens ?? 300,
            ...(env.AI_OLLAMA_NUM_CTX
              ? { num_ctx: env.AI_OLLAMA_NUM_CTX }
              : {}),
          },
          messages: [
            { role: "system", content: input.system },
            {
              role: "user",
              content: input.user,
              ...(input.images?.length ? { images: input.images } : {}),
            },
          ],
        }),
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { message?: { content?: string } };
    const text = body.message?.content?.trim();
    return text ? text : null;
  } catch {
    return null;
  }
}
