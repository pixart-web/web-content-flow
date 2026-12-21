import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  brokenReferences,
  generateShot,
  reorderStoryboard,
  scriptToStoryboard,
  type Storyboard,
  storyboardHash,
} from "@/domain/storyboard/storyboard";
import { saveAsset } from "@/server/assets/asset-service";
import { comfyShotAdapter } from "@/server/video/comfy-shot-adapter";

import { findRun, listRuns, recordRun } from "./studio-runs";

// Fases 18 e 19 on a page: each storyboard version is a run; reordering
// and rendering a shot append a new version, so earlier ones stay.

export type StoryboardRun = {
  board: Storyboard;
  title: string;
  hash: string;
  previous?: string | null;
  note?: string;
};
type Scene = {
  id: string;
  ordinal: number;
  purpose: string;
  visualDirection: string;
  estimatedDurationSeconds: number;
  voiceOver?: string;
  transition?: string;
};

// One scene per paragraph: first line is the purpose, the rest the visual.
// "Voice: ..." lines become the voice-over; "(match cut)" links scenes.
export function parsePlainScript(text: string): Scene[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map((block, index) => {
      const lines = block.split(/\r?\n/).map((line) => line.trim());
      const voice = lines.find((line) => /^voice:/i.test(line));
      const seconds = Number(
        /(\d+(?:\.\d+)?)\s*s\b/.exec(lines[0] ?? "")?.[1] ?? 3,
      );
      const visual =
        lines
          .slice(1)
          .filter((line) => line !== voice)
          .join(" ") || lines[0]!;
      return {
        id: `scene-${index + 1}`,
        ordinal: index + 1,
        purpose: lines[0]!
          .replace(/\(\s*\d+(?:\.\d+)?\s*s\s*\)/, "")
          .trim()
          .slice(0, 200),
        visualDirection: visual.slice(0, 1000),
        estimatedDurationSeconds: Math.min(30, Math.max(1, seconds)),
        ...(voice ? { voiceOver: voice.replace(/^voice:\s*/i, "") } : {}),
      };
    });
}

export async function createStoryboard(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    title: string;
    script?: string;
    itemId?: string;
  },
) {
  let scenes: Scene[] = [];
  if (input.itemId) {
    const item = await prisma.contentItem.findFirst({
      where: {
        id: input.itemId,
        projectId: input.projectId,
        project: { userId: input.userId },
        type: "VIDEO_SCRIPT",
      },
      include: { currentVersion: true },
    });
    const snapshot = item?.currentVersion?.snapshot as
      { scenes?: Scene[] } | undefined;
    scenes = snapshot?.scenes ?? [];
  } else scenes = parsePlainScript(input.script ?? "");
  if (scenes.length === 0)
    return {
      ok: false as const,
      message: "Write at least one scene, or pick a video script.",
    };
  const board = scriptToStoryboard({ scenes } as never);
  const run = await recordRun(prisma, {
    userId: input.userId,
    projectId: input.projectId,
    tool: "storyboard",
    summary: `Storyboard: ${input.title}`,
    metadata: {
      board,
      title: input.title,
      hash: storyboardHash(board),
      previous: null,
    } satisfies StoryboardRun,
  });
  return { ok: true as const, runId: run.id };
}

export const listStoryboards = (
  prisma: PrismaClient,
  input: { userId: string; projectId: string },
) => listRuns<StoryboardRun>(prisma, { ...input, tool: "storyboard" });
export const getStoryboard = (
  prisma: PrismaClient,
  input: { userId: string; projectId: string; runId: string },
) => findRun<StoryboardRun>(prisma, { ...input, tool: "storyboard" });

export async function reorderStoryboardRun(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    runId: string;
    order: readonly string[];
  },
) {
  const run = await getStoryboard(prisma, input);
  if (!run) return { ok: false as const, message: "Storyboard not found." };
  const board = reorderStoryboard(run.metadata.board, input.order);
  const broken = brokenReferences(board);
  const next = await recordRun(prisma, {
    userId: input.userId,
    projectId: input.projectId,
    tool: "storyboard",
    summary: `Storyboard reordered: ${run.metadata.title}`,
    metadata: {
      board,
      title: run.metadata.title,
      hash: storyboardHash(board),
      previous: run.id,
      note: broken.length
        ? broken.join(" ")
        : "Reordered; every reference still resolves.",
    } satisfies StoryboardRun,
  });
  return { ok: true as const, runId: next.id, broken };
}

// Runs after the response (minutes on this computer); the page shows
// the attempts when it is done.
export async function renderShotRun(
  prisma: PrismaClient,
  input: {
    userId: string;
    projectId: string;
    runId: string;
    sceneId: string;
    baseUrl: string;
    seed: number;
    startedId: string;
  },
) {
  const run = await getStoryboard(prisma, input);
  if (!run) return;
  const adapter = comfyShotAdapter({
    baseUrl: input.baseUrl,
    width: 512,
    height: 288,
    maxFrames: 33,
    steps: 8,
    store: async (bytes, request) => {
      const saved = await saveAsset(prisma, {
        userId: input.userId,
        projectId: input.projectId,
        fileName: `shot-${request.sceneId}.mp4`,
        bytes,
        kind: "VIDEO",
      });
      if (!saved.ok) throw new Error(saved.error.message);
      return saved.value.id;
    },
  });
  const before = storyboardHash(run.metadata.board);
  const result = await generateShot(
    run.metadata.board,
    input.sceneId,
    adapter,
    { seed: input.seed, maxAttempts: 2 },
  ).catch((error: unknown) => ({
    board: run.metadata.board,
    attempts: [
      {
        attempt: 1,
        ok: false,
        error: error instanceof Error ? error.message : "Shot failed.",
      },
    ],
    ok: false,
  }));
  await recordRun(prisma, {
    userId: input.userId,
    projectId: input.projectId,
    tool: "shot",
    summary: `${result.ok ? "Shot rendered" : "Shot failed"}: ${input.sceneId}`,
    metadata: {
      status: result.ok ? "done" : "failed",
      startedId: input.startedId,
      runId: run.id,
      sceneId: input.sceneId,
      attempts: result.attempts,
      ok: result.ok,
      storyboardUnchanged:
        !result.ok && storyboardHash(result.board) === before,
    },
  });
  if (result.ok)
    await recordRun(prisma, {
      userId: input.userId,
      projectId: input.projectId,
      tool: "storyboard",
      summary: `Shot added: ${run.metadata.title}`,
      metadata: {
        board: result.board,
        title: run.metadata.title,
        hash: storyboardHash(result.board),
        previous: run.id,
        note: `Shot rendered for ${input.sceneId}.`,
      } satisfies StoryboardRun,
    });
}
