// ComfyUI workflows in API format (Workflow → Export (API) in ComfyUI).
// Values written as "{{prompt}}", "{{negative_prompt}}", "{{seed}}",
// "{{width}}", "{{height}}", "{{frames}}", "{{fps}}" or "{{steps}}" are filled in for
// each clip. Without a {{prompt}} placeholder the positive CLIPTextEncode
// node (title containing "positive", else the first one) gets the prompt.

export type ComfyWorkflow = Record<
  string,
  {
    class_type: string;
    inputs: Record<string, unknown>;
    _meta?: { title?: string };
  }
>;

export type ComfyValues = {
  prompt: string;
  negativePrompt: string;
  seed: number;
  width: number;
  height: number;
  frames: number;
  fps: number;
  steps: number;
};

export const DEFAULT_NEGATIVE_PROMPT =
  "low quality, worst quality, deformed, distorted, blurry, watermark, text, subtitles, logo";

export function parseWorkflow(json: string): ComfyWorkflow {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error("The workflow is not valid JSON.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("The workflow must be a JSON object.");
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) throw new Error("The workflow has no nodes.");
  if ("nodes" in (value as object) && "links" in (value as object))
    throw new Error(
      "This is the editor format. In ComfyUI use Workflow → Export (API).",
    );
  for (const [id, node] of entries) {
    if (
      !node ||
      typeof node !== "object" ||
      typeof (node as { class_type?: unknown }).class_type !== "string" ||
      typeof (node as { inputs?: unknown }).inputs !== "object"
    )
      throw new Error(`Node ${id} is not in ComfyUI API format.`);
  }
  return value as ComfyWorkflow;
}

const NUMERIC: Record<string, keyof ComfyValues> = {
  "{{seed}}": "seed",
  "{{width}}": "width",
  "{{height}}": "height",
  "{{frames}}": "frames",
  "{{fps}}": "fps",
  "{{steps}}": "steps",
};

/** A copy of the workflow with this clip's values filled in. */
export function fillWorkflow(
  workflow: ComfyWorkflow,
  values: ComfyValues,
): ComfyWorkflow {
  const filled = structuredClone(workflow);
  let promptPlaced = false;
  for (const node of Object.values(filled))
    for (const [key, input] of Object.entries(node.inputs)) {
      if (typeof input !== "string") continue;
      if (input in NUMERIC) node.inputs[key] = values[NUMERIC[input]!];
      else if (input.includes("{{prompt}}")) {
        node.inputs[key] = input.replaceAll("{{prompt}}", values.prompt);
        promptPlaced = true;
      } else if (input.includes("{{negative_prompt}}"))
        node.inputs[key] = input.replaceAll(
          "{{negative_prompt}}",
          values.negativePrompt,
        );
    }
  if (!promptPlaced) {
    const encoders = Object.values(filled).filter(
      (node) => node.class_type === "CLIPTextEncode",
    );
    const positive =
      encoders.find((node) =>
        node._meta?.title?.toLocaleLowerCase().includes("positive"),
      ) ?? encoders[0];
    if (!positive)
      throw new Error(
        "The workflow has no {{prompt}} placeholder and no CLIPTextEncode node.",
      );
    positive.inputs.text = values.prompt;
  }
  return filled;
}

/** Output files listed in a ComfyUI /history entry: videos first. */
export function workflowOutputs(
  history: unknown,
): { filename: string; subfolder: string; type: string }[] {
  const outputs =
    (history as { outputs?: Record<string, Record<string, unknown>> })
      ?.outputs ?? {};
  const files: { filename: string; subfolder: string; type: string }[] = [];
  for (const output of Object.values(outputs))
    for (const list of Object.values(output)) {
      if (!Array.isArray(list)) continue;
      for (const entry of list) {
        const file = entry as {
          filename?: unknown;
          subfolder?: unknown;
          type?: unknown;
        };
        if (typeof file.filename === "string")
          files.push({
            filename: file.filename,
            subfolder: typeof file.subfolder === "string" ? file.subfolder : "",
            type: typeof file.type === "string" ? file.type : "output",
          });
      }
    }
  const video = /\.(mp4|webm|mov|gif|webp)$/i;
  return files.sort(
    (a, b) => Number(video.test(b.filename)) - Number(video.test(a.filename)),
  );
}

/**
 * Starter workflow: LTX-Video text-to-video with ComfyUI's core LTXV nodes.
 * It needs the LTX-Video checkpoint and the T5 text encoder in ComfyUI's
 * models folders; replace it with your own export for other models.
 */
export const LTXV_STARTER_WORKFLOW: ComfyWorkflow = {
  "1": {
    class_type: "CheckpointLoaderSimple",
    inputs: { ckpt_name: "ltx-video-2b-v0.9.5.safetensors" },
    _meta: { title: "LTX-Video checkpoint" },
  },
  "2": {
    class_type: "CLIPLoader",
    inputs: { clip_name: "t5xxl_fp16.safetensors", type: "ltxv" },
    _meta: { title: "T5 text encoder" },
  },
  "3": {
    class_type: "CLIPTextEncode",
    inputs: { text: "{{prompt}}", clip: ["2", 0] },
    _meta: { title: "Positive prompt" },
  },
  "4": {
    class_type: "CLIPTextEncode",
    inputs: { text: "{{negative_prompt}}", clip: ["2", 0] },
    _meta: { title: "Negative prompt" },
  },
  "5": {
    class_type: "LTXVConditioning",
    inputs: { positive: ["3", 0], negative: ["4", 0], frame_rate: "{{fps}}" },
  },
  "6": {
    class_type: "EmptyLTXVLatentVideo",
    inputs: {
      width: "{{width}}",
      height: "{{height}}",
      length: "{{frames}}",
      batch_size: 1,
    },
  },
  "7": {
    class_type: "LTXVScheduler",
    inputs: {
      steps: "{{steps}}",
      max_shift: 2.05,
      base_shift: 0.95,
      stretch: true,
      terminal: 0.1,
      latent: ["6", 0],
    },
  },
  "8": { class_type: "KSamplerSelect", inputs: { sampler_name: "euler" } },
  "9": { class_type: "RandomNoise", inputs: { noise_seed: "{{seed}}" } },
  "10": {
    class_type: "CFGGuider",
    inputs: { model: ["1", 0], positive: ["5", 0], negative: ["5", 1], cfg: 3 },
  },
  "11": {
    class_type: "SamplerCustomAdvanced",
    inputs: {
      noise: ["9", 0],
      guider: ["10", 0],
      sampler: ["8", 0],
      sigmas: ["7", 0],
      latent_image: ["6", 0],
    },
  },
  "12": {
    class_type: "VAEDecode",
    inputs: { samples: ["11", 0], vae: ["1", 2] },
  },
  "13": {
    class_type: "SaveWEBM",
    inputs: {
      images: ["12", 0],
      filename_prefix: "wcf/clip",
      codec: "vp9",
      fps: "{{fps}}",
      crf: 32,
    },
  },
};

/**
 * Starter workflow (default): Wan 2.2 TI2V 5B text-to-video, Apache-2.0, with
 * ComfyUI's core Wan nodes. Files (Comfy-Org/Wan_2.2_ComfyUI_Repackaged):
 * diffusion_models/wan2.2_ti2v_5B_fp16.safetensors,
 * text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors,
 * vae/wan2.2_vae.safetensors.
 */
export const WAN22_STARTER_WORKFLOW: ComfyWorkflow = {
  "1": {
    class_type: "UNETLoader",
    inputs: {
      unet_name: "wan2.2_ti2v_5B_fp16.safetensors",
      weight_dtype: "default",
    },
    _meta: { title: "Wan 2.2 TI2V 5B" },
  },
  "2": {
    class_type: "CLIPLoader",
    inputs: {
      clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
      type: "wan",
      device: "default",
    },
    _meta: { title: "UMT5 text encoder" },
  },
  "3": {
    class_type: "VAELoader",
    inputs: { vae_name: "wan2.2_vae.safetensors" },
  },
  "4": {
    class_type: "ModelSamplingSD3",
    inputs: { model: ["1", 0], shift: 8 },
  },
  "5": {
    class_type: "CLIPTextEncode",
    inputs: { text: "{{prompt}}", clip: ["2", 0] },
    _meta: { title: "Positive prompt" },
  },
  "6": {
    class_type: "CLIPTextEncode",
    inputs: { text: "{{negative_prompt}}", clip: ["2", 0] },
    _meta: { title: "Negative prompt" },
  },
  "7": {
    class_type: "Wan22ImageToVideoLatent",
    inputs: {
      vae: ["3", 0],
      width: "{{width}}",
      height: "{{height}}",
      length: "{{frames}}",
      batch_size: 1,
    },
  },
  "8": {
    class_type: "KSampler",
    inputs: {
      model: ["4", 0],
      seed: "{{seed}}",
      steps: "{{steps}}",
      cfg: 5,
      sampler_name: "uni_pc",
      scheduler: "simple",
      positive: ["5", 0],
      negative: ["6", 0],
      latent_image: ["7", 0],
      denoise: 1,
    },
  },
  "9": {
    class_type: "VAEDecode",
    inputs: { samples: ["8", 0], vae: ["3", 0] },
  },
  "10": {
    class_type: "CreateVideo",
    inputs: { images: ["9", 0], fps: "{{fps}}" },
  },
  "11": {
    class_type: "SaveVideo",
    inputs: {
      video: ["10", 0],
      filename_prefix: "wcf/clip",
      // ComfyUI 0.46 dynamic combo: nested inputs use dotted keys.
      format: "mp4",
      "format.codec": "h264",
    },
  },
};

/** 8n+1 frames: what LTX-Video needs, and also valid for Wan (4n+1). */
export function framesFor(durationSeconds: number, fps: number) {
  return Math.floor((durationSeconds * fps) / 8) * 8 + 1;
}
