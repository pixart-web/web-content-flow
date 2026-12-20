import "server-only";

import { readFile } from "node:fs/promises";

import type { PrismaClient } from "@/generated/prisma/client";
import {
  type CharacterSheet,
  characterPrompt,
  reviewContinuity,
} from "@/domain/character/character";
import { dominantColours } from "@/server/image/dominant-colours";
import { generateImage } from "@/server/image-generation/image-generation-service";
import { mediaPath } from "@/server/video/media-store";

import { findRun, listRuns, recordRun } from "./studio-runs";

type Owner = { userId: string; projectId: string };
export type CharacterRun = {
  sheet: CharacterSheet;
  shots: { action: string; setting: string }[];
  generated?: string[];
};

export const listCharacters = (prisma: PrismaClient, owner: Owner) =>
  listRuns<CharacterRun>(prisma, { ...owner, tool: "character" });
export const getCharacter = (
  prisma: PrismaClient,
  owner: Owner,
  runId: string,
) => findRun<CharacterRun>(prisma, { ...owner, tool: "character", runId });

export async function saveCharacter(
  prisma: PrismaClient,
  owner: Owner,
  run: CharacterRun,
) {
  return recordRun(prisma, {
    ...owner,
    tool: "character",
    summary: `Character: ${run.sheet.name}`,
    metadata: run,
  });
}

// Generates the three shots with the same traits and seed (FLUX.2, local).
export async function generateCharacterShots(
  prisma: PrismaClient,
  owner: Owner,
  runId: string,
  baseUrl: string,
) {
  const run = await getCharacter(prisma, owner, runId);
  if (!run) return;
  const generated: string[] = [];
  for (const shot of run.metadata.shots) {
    const result = await generateImage(prisma, {
      ...owner,
      baseUrl,
      params: {
        prompt: characterPrompt(run.metadata.sheet, shot),
        size: "small",
        steps: 4,
        seed: run.metadata.sheet.seed,
      },
    });
    if (result.ok) generated.push(result.assetId);
  }
  await saveCharacter(prisma, owner, { ...run.metadata, generated });
}

export async function reviewShots(
  prisma: PrismaClient,
  owner: Owner,
  sheet: CharacterSheet,
  assetIds: readonly string[],
) {
  const assets = await prisma.asset.findMany({
    where: {
      id: { in: [...assetIds] },
      projectId: owner.projectId,
      project: { userId: owner.userId },
    },
  });
  const shots = [];
  for (const id of assetIds) {
    const asset = assets.find((a) => a.id === id);
    if (!asset) continue;
    const bytes = await readFile(mediaPath(asset.storagePath)).catch(
      () => null,
    );
    if (bytes)
      shots.push({ shotId: id, colours: await dominantColours(bytes, 4096) });
  }
  return { review: reviewContinuity(sheet, shots), colours: shots };
}
