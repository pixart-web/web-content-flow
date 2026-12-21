import { describe, expect, it } from "vitest";

import { timelineFromCinemaDocument } from "@/domain/cinema/timeline";

import {
  brokenReferences,
  generateShot,
  reorderStoryboard,
  type ShotAdapter,
  scriptToStoryboard,
  storyboardHash,
} from "./storyboard";

const scene = (
  id: string,
  ordinal: number,
  seconds: number,
  visualDirection: string,
  extra: Record<string, string> = {},
) => ({
  id,
  ordinal,
  estimatedDurationSeconds: seconds,
  purpose: `Purpose ${id}`,
  visualDirection,
  ...extra,
});
const script = {
  scenes: [
    scene(
      "open",
      1,
      4,
      "Wide shot of the bakery at dawn, Rita unlocks the door",
    ),
    scene("dough", 2, 6, "Close-up of hands kneading dough", {
      voiceOver: "Twenty-four hours of patience.",
    }),
    scene(
      "oven",
      3,
      5,
      "Match cut to the same hands pulling bread from the oven, Rita smiles",
      { onScreenText: "Since 1962" },
    ),
  ],
};

describe("storyboard (fase 18)", () => {
  it("turns a script into three scenes and keeps references after reordering", () => {
    const board = scriptToStoryboard(script, {
      characters: ["Rita"],
      placeholderAsset: "placeholder",
    });
    expect(board.cinema.scenes.map((s) => s.id)).toEqual([
      "sc-open",
      "sc-dough",
      "sc-oven",
    ]);
    expect(board.panels["sc-oven"]).toMatchObject({
      scriptSceneId: "oven",
      frames: 125,
      continuesFrom: ["sc-dough"],
      characters: ["Rita"],
      onScreenText: "Since 1962",
    });
    expect(board.panels["sc-dough"]!.voiceOver).toBe(
      "Twenty-four hours of patience.",
    );
    const before = structuredClone(board);
    const moved = reorderStoryboard(board, ["sc-oven", "sc-open", "sc-dough"]);
    expect(moved.cinema.scenes.map((s) => s.id)).toEqual([
      "sc-oven",
      "sc-open",
      "sc-dough",
    ]);
    expect(brokenReferences(moved)).toEqual([]);
    for (const s of moved.cinema.scenes)
      expect(moved.panels[s.id]).toEqual(board.panels[s.id]);
    expect(moved.panels["sc-oven"]!.continuesFrom).toEqual(["sc-dough"]);
    expect(board).toEqual(before);
    const timeline = timelineFromCinemaDocument(moved.cinema);
    expect(timeline.tracks[0]!.items.map((i) => [i.id, i.start])).toEqual([
      ["sc-oven-1", 0],
      ["sc-open-1", 125],
      ["sc-dough-1", 225],
    ]);
    expect(() => reorderStoryboard(board, ["sc-oven", "sc-open"])).toThrow();
  });
});

describe("shot generation (fase 19)", () => {
  it("retries a failed shot without losing the storyboard and attaches the clip on success", async () => {
    const board = scriptToStoryboard(script);
    const hash = storyboardHash(board);
    let calls = 0;
    const flaky: ShotAdapter = {
      id: "test",
      generate: async (request) =>
        ++calls === 1
          ? { ok: false, error: "ComfyUI ran out of memory", retryable: true }
          : { ok: true, asset: `clip-${request.sceneId}-${request.seed}` },
    };
    const result = await generateShot(board, "sc-dough", flaky, { seed: 7 });
    expect(result.ok).toBe(true);
    expect(result.attempts).toEqual([
      { attempt: 1, ok: false, error: "ComfyUI ran out of memory" },
      { attempt: 2, ok: true },
    ]);
    expect(
      result.board.cinema.scenes.find((s) => s.id === "sc-dough")!.clips,
    ).toEqual([{ asset: "clip-sc-dough-7", start: 0, frames: 150 }]);
    expect(storyboardHash(board)).toBe(hash);
    expect(result.board.panels).toEqual(board.panels);
  });

  it("keeps the storyboard unchanged when every attempt fails or the error is final", async () => {
    const board = scriptToStoryboard(script);
    const hash = storyboardHash(board);
    const broken: ShotAdapter = {
      id: "test",
      generate: async () => ({
        ok: false,
        error: "Model missing",
        retryable: false,
      }),
    };
    const result = await generateShot(board, "sc-open", broken, { seed: 1 });
    expect(result.ok).toBe(false);
    expect(result.attempts).toHaveLength(1);
    expect(storyboardHash(result.board)).toBe(hash);
  });
});
