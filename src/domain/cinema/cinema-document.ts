import { z } from "zod";

import {
  type AssetManifest,
  exportReadiness,
  LocalAssetIdSchema,
  type OpenResult,
  openVersioned,
} from "../studio-contracts/studio-contracts";

// CS-A1 (docs/technical/62): projects, scenes and sequences of the Cinema
// Studio. Pure document model: no persistence, no rendering. Timeline maths
// (CS-A2) and generation (CS-A3) build on this shape.

const StableIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

// Rational frame rate [numerator, denominator], e.g. [25, 1] or [30000, 1001].
export const FrameRateSchema = z.tuple([
  z.number().int().positive().max(1_000_000),
  z.number().int().positive().max(1_000_000),
]);

export const CinemaClipSchema = z
  .object({
    asset: LocalAssetIdSchema,
    // Whole frames only (CS-A2): position in the scene and length.
    start: z.number().int().nonnegative(),
    frames: z.number().int().positive(),
  })
  .strict();

export const CinemaSceneSchema = z
  .object({
    id: StableIdSchema,
    title: z.string().max(200).optional(),
    clips: z.array(CinemaClipSchema),
  })
  .strict();

export const CinemaDocumentV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    fps: FrameRateSchema,
    // Array order is the explicit scene order.
    scenes: z.array(CinemaSceneSchema),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const seen = new Set<string>();
    doc.scenes.forEach((scene, index) => {
      if (seen.has(scene.id))
        ctx.addIssue({
          code: "custom",
          path: ["scenes", index, "id"],
          message: `Duplicate scene id "${scene.id}".`,
        });
      seen.add(scene.id);
    });
  });

export type CinemaDocument = z.infer<typeof CinemaDocumentV1Schema>;
export type CinemaScene = CinemaDocument["scenes"][number];

export const CINEMA_SCHEMA_VERSION = 1;

export function openCinemaDocument(raw: unknown): OpenResult<CinemaDocument> {
  return openVersioned(raw, { 1: CinemaDocumentV1Schema });
}

// Serialises for storage; reopening must give an equal document.
export function serializeCinemaDocument(doc: CinemaDocument): string {
  return JSON.stringify(CinemaDocumentV1Schema.parse(doc));
}

// Returns a new document with the scenes in `orderedIds`, which must name
// every scene exactly once. The input document is never modified.
export function reorderScenes(
  doc: CinemaDocument,
  orderedIds: readonly string[],
): CinemaDocument {
  const byId = new Map(doc.scenes.map((scene) => [scene.id, scene]));
  if (
    orderedIds.length !== doc.scenes.length ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((id) => !byId.has(id))
  )
    throw new Error("The new order must list every scene exactly once.");
  return CinemaDocumentV1Schema.parse({
    ...structuredClone(doc),
    scenes: orderedIds.map((id) => structuredClone(byId.get(id)!)),
  });
}

export function cinemaAssetIds(doc: CinemaDocument): string[] {
  return [
    ...new Set(doc.scenes.flatMap((scene) => scene.clips.map((c) => c.asset))),
  ];
}

// Export stays blocked while any clip points at a missing or foreign asset.
export function cinemaExportReadiness(
  doc: CinemaDocument,
  manifest: AssetManifest,
  tenantId: string,
) {
  return exportReadiness(cinemaAssetIds(doc), manifest, tenantId);
}
