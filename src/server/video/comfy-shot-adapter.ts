import "server-only";

import type {
  ShotAdapter,
  ShotRequest,
  ShotResult,
} from "@/domain/storyboard/storyboard";
import {
  DEFAULT_NEGATIVE_PROMPT,
  fillWorkflow,
  WAN22_STARTER_WORKFLOW,
} from "@/domain/video-render/comfy-workflow";

import { comfyFile, comfyPoll, comfySubmit } from "./comfyui-client";

// Fase 19 (CS-A3): the local ComfyUI as a shot adapter, using the Wan 2.2
// starter workflow (Apache 2.0). `store` keeps the file and returns the
// asset id the storyboard will point at.
export function comfyShotAdapter(options: {
  baseUrl: string;
  width?: number;
  height?: number;
  store: (bytes: Uint8Array, request: ShotRequest) => Promise<string>;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  // A quick preview: fewer frames (kept at 4n+1 for Wan) and steps.
  maxFrames?: number;
  steps?: number;
}): ShotAdapter {
  const sleep =
    options.sleep ??
    ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  return {
    id: "comfyui-wan22",
    async generate(request): Promise<ShotResult> {
      let promptId: string;
      try {
        promptId = await comfySubmit(
          options.baseUrl,
          fillWorkflow(WAN22_STARTER_WORKFLOW, {
            prompt: request.prompt,
            negativePrompt: DEFAULT_NEGATIVE_PROMPT,
            seed: request.seed,
            width: options.width ?? 704,
            height: options.height ?? 1280,
            frames: options.maxFrames
              ? Math.max(
                  5,
                  Math.floor(
                    (Math.min(request.frames, options.maxFrames) - 1) / 4,
                  ) *
                    4 +
                    1,
                )
              : request.frames,
            fps: Math.round(request.fps[0] / request.fps[1]),
            steps: options.steps ?? 20,
          }),
        );
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : "ComfyUI refused the shot.",
          retryable: true,
        };
      }
      const deadline = Date.now() + (options.timeoutMs ?? 30 * 60_000);
      for (;;) {
        const poll = await comfyPoll(options.baseUrl, promptId);
        if (poll.state === "failed")
          return {
            ok: false,
            error: poll.error,
            retryable: !/not found|missing|invalid/i.test(poll.error),
          };
        if (poll.state === "done") {
          const response = await comfyFile(options.baseUrl, poll.file);
          if (!response.ok)
            return {
              ok: false,
              error: "The clip could not be read.",
              retryable: true,
            };
          return {
            ok: true,
            asset: await options.store(
              new Uint8Array(await response.arrayBuffer()),
              request,
            ),
          };
        }
        if (Date.now() > deadline)
          return {
            ok: false,
            error: "ComfyUI took too long.",
            retryable: true,
          };
        await sleep(2000);
      }
    },
  };
}
