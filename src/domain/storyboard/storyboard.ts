import { createHash } from "node:crypto";

import {
  type CinemaDocument,
  CinemaDocumentV1Schema,
  reorderScenes,
} from "@/domain/cinema/cinema-document";
import type { VideoScriptSnapshot } from "@/domain/video/video-schemas";

// Fase 18 (Storyboard & Script Studio): a script becomes a storyboard of
// scenes with stable ids. Everything that points at a scene (panels, the
// shots generated for it, "continues from" links, characters) points at
// the id, never at the position, so reordering keeps every reference.
//
// Fase 19 (AI Video Generation, CS-A3): a shot is generated through an
// adapter; a failed attempt is retried without touching the storyboard,
// and the clip is attached only after it succeeds.

export type StoryboardPanel = Readonly<{
  sceneId: string;
  scriptSceneId: string;
  title: string;
  frames: number;
  visual: string;
  voiceOver?: string;
  onScreenText?: string;
  characters: readonly string[];
  // Scene ids this scene continues from (match cut, same location...).
  continuesFrom: readonly string[];
}>;

export type Storyboard = Readonly<{
  cinema: CinemaDocument;
  panels: Readonly<Record<string, StoryboardPanel>>;
}>;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export function scriptToStoryboard(
  script: Pick<VideoScriptSnapshot, "scenes">,
  options: {
    fps?: [number, number];
    characters?: readonly string[];
    placeholderAsset?: string;
  } = {},
): Storyboard {
  const fps = options.fps ?? [25, 1];
  const sorted = [...script.scenes].sort((a, b) => a.ordinal - b.ordinal);
  const panels: Record<string, StoryboardPanel> = {};
  const scenes = sorted.map((scene, index) => {
    const sceneId = `sc-${slug(scene.id) || index + 1}`;
    const frames = Math.round(
      (scene.estimatedDurationSeconds * fps[0]) / fps[1],
    );
    const text =
      `${scene.visualDirection} ${scene.shotDescription ?? ""} ${scene.transition ?? ""}`.toLowerCase();
    panels[sceneId] = {
      sceneId,
      scriptSceneId: scene.id,
      title: scene.purpose.slice(0, 200),
      frames,
      visual: scene.visualDirection,
      ...((scene.voiceOver ?? scene.spokenText)
        ? { voiceOver: scene.voiceOver ?? scene.spokenText! }
        : {}),
      ...(scene.onScreenText ? { onScreenText: scene.onScreenText } : {}),
      characters: (options.characters ?? []).filter((name) =>
        text.includes(name.toLowerCase()),
      ),
      // A match cut or "same" setting links back to the previous scene.
      continuesFrom:
        index > 0 &&
        /match cut|same (place|location|setting|shot)|continu/.test(text)
          ? [`sc-${slug(sorted[index - 1]!.id) || index}`]
          : [],
    };
    return {
      id: sceneId,
      title: scene.purpose.slice(0, 200),
      clips: options.placeholderAsset
        ? [{ asset: options.placeholderAsset, start: 0, frames }]
        : [],
    };
  });
  return {
    cinema: CinemaDocumentV1Schema.parse({ schemaVersion: 1, fps, scenes }),
    panels,
  };
}

export function reorderStoryboard(
  board: Storyboard,
  orderedIds: readonly string[],
): Storyboard {
  return {
    cinema: reorderScenes(board.cinema, orderedIds),
    panels: structuredClone(board.panels) as Storyboard["panels"],
  };
}

// Every reference must name a scene that still exists.
export function brokenReferences(board: Storyboard): string[] {
  const ids = new Set(board.cinema.scenes.map((scene) => scene.id));
  const issues: string[] = [];
  for (const scene of board.cinema.scenes) {
    const panel = board.panels[scene.id];
    if (!panel) issues.push(`Scene ${scene.id} has no panel.`);
    for (const target of panel?.continuesFrom ?? [])
      if (!ids.has(target))
        issues.push(`Scene ${scene.id} continues from a missing scene.`);
  }
  return issues;
}

export const storyboardHash = (board: Storyboard) =>
  createHash("sha256").update(JSON.stringify(board)).digest("hex");

// --- Fase 19: shot generation through an adapter (CS-A3). ---

export type ShotRequest = Readonly<{
  sceneId: string;
  prompt: string;
  frames: number;
  fps: [number, number];
  seed: number;
}>;
export type ShotResult =
  | { ok: true; asset: string }
  | { ok: false; error: string; retryable: boolean };
export interface ShotAdapter {
  readonly id: string;
  generate(request: ShotRequest): Promise<ShotResult>;
}

export type ShotAttempt = Readonly<{
  attempt: number;
  ok: boolean;
  error?: string;
}>;

export function shotRequest(
  board: Storyboard,
  sceneId: string,
  seed: number,
): ShotRequest {
  const panel = board.panels[sceneId];
  if (!panel) throw new Error("Unknown scene.");
  return {
    sceneId,
    prompt: panel.visual,
    frames: panel.frames,
    fps: board.cinema.fps,
    seed,
  };
}

export async function generateShot(
  board: Storyboard,
  sceneId: string,
  adapter: ShotAdapter,
  options: { seed: number; maxAttempts?: number },
): Promise<{ board: Storyboard; attempts: ShotAttempt[]; ok: boolean }> {
  const request = shotRequest(board, sceneId, options.seed);
  const attempts: ShotAttempt[] = [];
  for (let attempt = 1; attempt <= (options.maxAttempts ?? 3); attempt += 1) {
    const result = await adapter.generate(request);
    if (result.ok) {
      attempts.push({ attempt, ok: true });
      const cinema = CinemaDocumentV1Schema.parse({
        ...structuredClone(board.cinema),
        scenes: board.cinema.scenes.map((scene) =>
          scene.id === sceneId
            ? {
                ...structuredClone(scene),
                clips: [
                  { asset: result.asset, start: 0, frames: request.frames },
                ],
              }
            : structuredClone(scene),
        ),
      });
      return { board: { cinema, panels: board.panels }, attempts, ok: true };
    }
    attempts.push({ attempt, ok: false, error: result.error });
    if (!result.retryable) break;
  }
  // Failure: the storyboard is returned exactly as it came in.
  return { board, attempts, ok: false };
}
