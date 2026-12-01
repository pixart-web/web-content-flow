import { describe, expect, it } from "vitest";

import {
  fillWorkflow,
  framesFor,
  LTXV_STARTER_WORKFLOW,
  WAN22_STARTER_WORKFLOW,
  parseWorkflow,
  workflowOutputs,
} from "./comfy-workflow";
import { clipPromptsFor } from "./render-prompts";
import {
  dimensionsFor,
  estimateMiniMaxCost,
  RenderRequestSchema,
  supportedResolutions,
} from "./render-options";

const values = {
  prompt: "A runner crosses a bridge at dawn",
  negativePrompt: "blurry",
  seed: 7,
  width: 512,
  height: 896,
  frames: 97,
  fps: 24,
  steps: 12,
};

describe("ComfyUI workflows", () => {
  it("fills placeholders with strings and numbers", () => {
    const filled = fillWorkflow(LTXV_STARTER_WORKFLOW, values);
    expect(filled["3"]!.inputs.text).toBe(values.prompt);
    expect(filled["4"]!.inputs.text).toBe("blurry");
    expect(filled["6"]!.inputs.width).toBe(512);
    expect(filled["6"]!.inputs.length).toBe(97);
    expect(filled["9"]!.inputs.noise_seed).toBe(7);
    // The template itself is untouched.
    expect(LTXV_STARTER_WORKFLOW["3"]!.inputs.text).toBe("{{prompt}}");
  });

  it("fills the Wan 2.2 starter", () => {
    const filled = fillWorkflow(WAN22_STARTER_WORKFLOW, values);
    expect(filled["5"]!.inputs.text).toBe(values.prompt);
    expect(filled["7"]!.inputs).toMatchObject({
      width: 512,
      height: 896,
      length: 97,
    });
    expect(filled["8"]!.inputs.seed).toBe(7);
    expect(filled["8"]!.inputs.steps).toBe(12);
    expect(filled["10"]!.inputs.fps).toBe(24);
    expect(filled["11"]!.inputs["format.codec"]).toBe("h264");
  });

  it("puts the prompt in the positive encoder without placeholders", () => {
    const workflow = parseWorkflow(
      JSON.stringify({
        "1": {
          class_type: "CLIPTextEncode",
          inputs: { text: "bad" },
          _meta: { title: "Negative" },
        },
        "2": {
          class_type: "CLIPTextEncode",
          inputs: { text: "old" },
          _meta: { title: "Positive Prompt" },
        },
      }),
    );
    expect(fillWorkflow(workflow, values)["2"]!.inputs.text).toBe(
      values.prompt,
    );
  });

  it("rejects the editor format", () => {
    expect(() => parseWorkflow('{"nodes":[],"links":[]}')).toThrow(
      /Export \(API\)/,
    );
  });

  it("lists outputs with videos first and counts LTX frames", () => {
    const outputs = workflowOutputs({
      outputs: {
        "9": { images: [{ filename: "a.png", subfolder: "", type: "output" }] },
        "13": {
          images: [{ filename: "clip.webm", subfolder: "wcf", type: "output" }],
        },
      },
    });
    expect(outputs[0]!.filename).toBe("clip.webm");
    expect(framesFor(4, 24)).toBe(97);
  });
});

describe("render options", () => {
  it("shrinks draft dimensions to multiples of 32", () => {
    expect(dimensionsFor("9:16", "draft")).toEqual({ width: 352, height: 608 });
    expect(dimensionsFor("9:16")).toEqual({ width: 512, height: 896 });
  });

  it("estimates MiniMax cost and its resolutions", () => {
    expect(estimateMiniMaxCost("MiniMax-H3-Lite", "768P", 6)).toBe(0.24);
    expect(estimateMiniMaxCost("MiniMax-H3-Lite", "2K", 6)).toBeNull();
    expect(supportedResolutions("MiniMax-H3")).toContain("2K");
  });

  it("requires the cost confirmation for paid renders only", () => {
    const base = {
      clipKey: "s1",
      label: "Scene 1",
      prompt: "A runner crosses a bridge at dawn",
      durationSeconds: 6,
    };
    expect(
      RenderRequestSchema.safeParse({ ...base, provider: "comfyui" }).success,
    ).toBe(true);
    expect(
      RenderRequestSchema.safeParse({ ...base, provider: "minimax" }).success,
    ).toBe(false);
    expect(
      RenderRequestSchema.safeParse({
        ...base,
        provider: "minimax",
        acceptedCostUsd: 0.24,
      }).success,
    ).toBe(true);
  });
});

describe("clip prompts", () => {
  it("returns nothing for other content", () => {
    expect(clipPromptsFor({ contentType: "VIDEO_CAPTION" })).toEqual([]);
  });
});
