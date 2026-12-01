import { z } from "zod";

// Video render options and the MiniMax price list (USD per second of output,
// from platform.minimax.io/docs/pricing, read 2026-12-01). Prices change:
// the estimate is shown before every paid render and is only an estimate.

export const VIDEO_PROVIDERS = ["comfyui", "minimax"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export const MINIMAX_MODELS = [
  "MiniMax-H3",
  "MiniMax-H3-Highspeed",
  "MiniMax-H3-Lite",
] as const;
export type MiniMaxModel = (typeof MINIMAX_MODELS)[number];

export const RESOLUTIONS = ["480P", "768P", "2K"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const RATIOS = ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"] as const;

// Local quality: draft is ~0.45× the pixels and 12 steps, about 6× faster.
// Measured with Wan 2.2 5B on an Apple M4 / 32 GB (2026-12-01): standard
// 512×896, 97 frames, 20 steps took 127 s per step (≈ 45 min plus decode).
export const QUALITIES = ["draft", "standard"] as const;
export type Quality = (typeof QUALITIES)[number];
export const STEPS: Record<Quality, number> = { draft: 12, standard: 20 };

const PRICE_PER_SECOND: Record<
  MiniMaxModel,
  Partial<Record<Resolution, number>>
> = {
  "MiniMax-H3": { "480P": 0.08, "768P": 0.08, "2K": 0.13 },
  "MiniMax-H3-Highspeed": { "480P": 0.04, "768P": 0.06 },
  "MiniMax-H3-Lite": { "480P": 0.025, "768P": 0.04 },
};

export function supportedResolutions(model: MiniMaxModel): Resolution[] {
  return RESOLUTIONS.filter(
    (resolution) => PRICE_PER_SECOND[model][resolution] !== undefined,
  );
}

/** Estimated cost in USD, or null when the combination is not offered. */
export function estimateMiniMaxCost(
  model: MiniMaxModel,
  resolution: Resolution,
  durationSeconds: number,
): number | null {
  const price = PRICE_PER_SECOND[model][resolution];
  return price === undefined
    ? null
    : Math.round(price * durationSeconds * 1000) / 1000;
}

export const RenderRequestSchema = z
  .object({
    provider: z.enum(VIDEO_PROVIDERS),
    clipKey: z.string().min(1).max(80),
    label: z.string().trim().min(1).max(80),
    prompt: z.string().trim().min(10).max(7000),
    durationSeconds: z.coerce.number().int().min(4).max(15),
    ratio: z.enum(RATIOS).default("9:16"),
    model: z.enum(MINIMAX_MODELS).default("MiniMax-H3-Lite"),
    resolution: z.enum(RESOLUTIONS).default("768P"),
    generateAudio: z.coerce.boolean().default(false),
    quality: z.enum(QUALITIES).default("draft"),
    // Paid renders need an explicit confirmation of the estimated cost.
    acceptedCostUsd: z.coerce.number().min(0).max(100).optional(),
  })
  .superRefine((value, context) => {
    if (value.provider !== "minimax") return;
    const cost = estimateMiniMaxCost(
      value.model,
      value.resolution,
      value.durationSeconds,
    );
    if (cost === null)
      context.addIssue({
        code: "custom",
        path: ["resolution"],
        message: `${value.model} does not offer ${value.resolution}.`,
      });
    else if (
      value.acceptedCostUsd === undefined ||
      value.acceptedCostUsd + 1e-9 < cost
    )
      context.addIssue({
        code: "custom",
        path: ["acceptedCostUsd"],
        message: "Confirm the estimated cost before rendering.",
      });
  });
export type RenderRequest = z.infer<typeof RenderRequestSchema>;

/** Width × height (multiples of 32) for a ratio and a local quality. */
export function dimensionsFor(
  ratio: (typeof RATIOS)[number],
  quality: Quality = "standard",
) {
  const map: Record<(typeof RATIOS)[number], [number, number]> = {
    "9:16": [512, 896],
    "16:9": [896, 512],
    "1:1": [704, 704],
    "4:3": [768, 576],
    "3:4": [576, 768],
    "21:9": [1024, 448],
  };
  const [width, height] = map[ratio];
  if (quality === "standard") return { width, height };
  const round = (value: number) =>
    Math.max(256, Math.round((value * 0.68) / 32) * 32);
  return { width: round(width), height: round(height) };
}
