import { z } from "zod";

import type { ComfyWorkflow } from "@/domain/video-render/comfy-workflow";

// Fase 12: text-to-image with FLUX.2 [klein] 4B (Apache 2.0, D-3) through
// the local ComfyUI. The distilled model needs 4 steps and no guidance.

export const IMAGE_MODEL = {
  id: "flux2-klein-4b-fp8",
  label: "FLUX.2 [klein] 4B (FP8)",
  licence: "Apache-2.0",
  unet: "flux-2-klein-4b-fp8.safetensors",
  textEncoder: "qwen_3_4b.safetensors",
  vae: "flux2-vae.safetensors",
} as const;

export const IMAGE_SIZES = {
  square: { width: 1024, height: 1024 },
  portrait: { width: 832, height: 1216 },
  landscape: { width: 1216, height: 832 },
  small: { width: 512, height: 512 },
} as const;

export const ImageGenerationParamsSchema = z
  .object({
    prompt: z.string().trim().min(3).max(2000),
    size: z
      .enum(["square", "portrait", "landscape", "small"])
      .default("square"),
    steps: z.number().int().min(1).max(12).default(4),
    seed: z
      .number()
      .int()
      .min(0)
      .max(2 ** 48)
      .optional(),
  })
  .strict();
export type ImageGenerationParams = z.infer<typeof ImageGenerationParamsSchema>;

export type ImageGenerationRecord = Readonly<{
  model: typeof IMAGE_MODEL.id;
  modelLabel: string;
  licence: string;
  prompt: string;
  size: ImageGenerationParams["size"];
  width: number;
  height: number;
  steps: number;
  seed: number;
  sampler: "euler";
  cfg: 1;
  promptId: string;
  durationMs: number;
  sha256: string;
}>;

export function fluxWorkflow(
  params: ImageGenerationParams & { seed: number },
  filenamePrefix = "wcf/image",
): ComfyWorkflow {
  const { width, height } = IMAGE_SIZES[params.size];
  return {
    "1": {
      class_type: "UNETLoader",
      inputs: { unet_name: IMAGE_MODEL.unet, weight_dtype: "default" },
    },
    "2": {
      class_type: "CLIPLoader",
      inputs: {
        clip_name: IMAGE_MODEL.textEncoder,
        type: "flux2",
        device: "default",
      },
    },
    "3": { class_type: "VAELoader", inputs: { vae_name: IMAGE_MODEL.vae } },
    "4": {
      class_type: "CLIPTextEncode",
      inputs: { text: params.prompt, clip: ["2", 0] },
    },
    "5": {
      class_type: "ConditioningZeroOut",
      inputs: { conditioning: ["4", 0] },
    },
    "6": {
      class_type: "CFGGuider",
      inputs: {
        model: ["1", 0],
        positive: ["4", 0],
        negative: ["5", 0],
        cfg: 1,
      },
    },
    "7": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
    "8": {
      class_type: "Flux2Scheduler",
      inputs: { steps: params.steps, width, height },
    },
    "9": { class_type: "RandomNoise", inputs: { noise_seed: params.seed } },
    "10": {
      class_type: "EmptyFlux2LatentImage",
      inputs: { width, height, batch_size: 1 },
    },
    "11": {
      class_type: "SamplerCustomAdvanced",
      inputs: {
        noise: ["9", 0],
        guider: ["6", 0],
        sampler: ["7", 0],
        sigmas: ["8", 0],
        latent_image: ["10", 0],
      },
    },
    "12": {
      class_type: "VAEDecode",
      inputs: { samples: ["11", 0], vae: ["3", 0] },
    },
    "13": {
      class_type: "SaveImage",
      inputs: { images: ["12", 0], filename_prefix: filenamePrefix },
    },
  };
}
