import { z } from "zod";

import { LocalAssetIdSchema } from "../studio-contracts/studio-contracts";
import { type CinemaDocument, FrameRateSchema } from "./cinema-document";

// CS-A2 (docs/technical/62): timeline and composition of the Cinema Studio.
// Time is whole frames at a rational rate; an item covers the half-open
// interval [start, start + frames). Tracks are ordered (index 0 is the
// bottom layer) and items on one track never overlap. Pure model: no
// persistence and no rendering. Seconds exist only at the ffmpeg boundary
// (`framesToSeconds`).

const StableIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);

export const TimelineItemSchema = z
  .object({
    id: StableIdSchema,
    asset: LocalAssetIdSchema,
    // Position on the timeline, in frames.
    start: z.number().int().nonnegative(),
    frames: z.number().int().positive(),
    // First frame used from the asset (the in-point), in frames.
    sourceStart: z.number().int().nonnegative(),
  })
  .strict();

export const TimelineTrackSchema = z
  .object({
    id: StableIdSchema,
    kind: z.enum(["video", "audio", "subtitle"]),
    items: z.array(TimelineItemSchema),
  })
  .strict();

export const TimelineV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    fps: FrameRateSchema,
    tracks: z.array(TimelineTrackSchema),
  })
  .strict()
  .superRefine((timeline, ctx) => {
    const ids = new Set<string>();
    timeline.tracks.forEach((track, t) => {
      if (ids.has(track.id))
        ctx.addIssue({
          code: "custom",
          path: ["tracks", t, "id"],
          message: `Duplicate id "${track.id}".`,
        });
      ids.add(track.id);
      const sorted = [...track.items].sort((a, b) => a.start - b.start);
      track.items.forEach((item, i) => {
        if (ids.has(item.id))
          ctx.addIssue({
            code: "custom",
            path: ["tracks", t, "items", i, "id"],
            message: `Duplicate id "${item.id}".`,
          });
        ids.add(item.id);
      });
      for (let i = 1; i < sorted.length; i += 1) {
        const previous = sorted[i - 1]!;
        if (sorted[i]!.start < previous.start + previous.frames)
          ctx.addIssue({
            code: "custom",
            path: ["tracks", t, "items"],
            message: `Items "${previous.id}" and "${sorted[i]!.id}" overlap on track "${track.id}".`,
          });
      }
    });
  });

export type Timeline = z.infer<typeof TimelineV1Schema>;
export type TimelineTrack = Timeline["tracks"][number];
export type TimelineItem = TimelineTrack["items"][number];

const end = (item: TimelineItem) => item.start + item.frames;

function withTrack(
  timeline: Timeline,
  trackId: string,
  change: (items: TimelineItem[]) => TimelineItem[],
): Timeline {
  if (!timeline.tracks.some((track) => track.id === trackId))
    throw new Error(`Unknown track "${trackId}".`);
  const next = structuredClone(timeline);
  next.tracks = next.tracks.map((track) =>
    track.id === trackId
      ? {
          ...track,
          items: change(track.items).sort((a, b) => a.start - b.start),
        }
      : track,
  );
  return TimelineV1Schema.parse(next);
}

/** Last frame (exclusive) covered by any item: the timeline's length. */
export function timelineFrames(timeline: Timeline): number {
  return Math.max(
    0,
    ...timeline.tracks.flatMap((track) => track.items.map(end)),
  );
}

/** Uncovered intervals [start, end) on a track, from frame 0 to its last item. */
export function trackGaps(
  timeline: Timeline,
  trackId: string,
): Array<[number, number]> {
  const track = timeline.tracks.find((t) => t.id === trackId);
  if (!track) throw new Error(`Unknown track "${trackId}".`);
  const gaps: Array<[number, number]> = [];
  let cursor = 0;
  for (const item of [...track.items].sort((a, b) => a.start - b.start)) {
    if (item.start > cursor) gaps.push([cursor, item.start]);
    cursor = Math.max(cursor, end(item));
  }
  return gaps;
}

/** Appends an item right after the track's last item, with no gap. */
export function appendItem(
  timeline: Timeline,
  trackId: string,
  item: { id: string; asset: string; frames: number; sourceStart?: number },
): Timeline {
  return withTrack(timeline, trackId, (items) => [
    ...items,
    {
      id: item.id,
      asset: item.asset,
      start: Math.max(0, ...items.map(end)),
      frames: item.frames,
      sourceStart: item.sourceStart ?? 0,
    },
  ]);
}

/**
 * Cuts an item in two at timeline frame `at` (strictly inside the item).
 * The left part keeps the id; the right part gets `newId`. No frame is lost.
 */
export function splitItem(
  timeline: Timeline,
  itemId: string,
  at: number,
  newId: string,
): Timeline {
  const track = timeline.tracks.find((t) =>
    t.items.some((item) => item.id === itemId),
  );
  if (!track) throw new Error(`Unknown item "${itemId}".`);
  return withTrack(timeline, track.id, (items) =>
    items.flatMap((item) => {
      if (item.id !== itemId) return [item];
      if (!Number.isInteger(at) || at <= item.start || at >= end(item))
        throw new Error("The cut must fall strictly inside the item.");
      const left = at - item.start;
      return [
        { ...item, frames: left },
        {
          ...item,
          id: newId,
          start: at,
          frames: item.frames - left,
          sourceStart: item.sourceStart + left,
        },
      ];
    }),
  );
}

/**
 * Undoes a cut: joins `rightId` into `leftId` when they are adjacent on the
 * same track and continue the same asset without a jump in the source.
 */
export function joinItems(
  timeline: Timeline,
  leftId: string,
  rightId: string,
): Timeline {
  const track = timeline.tracks.find((t) =>
    t.items.some((item) => item.id === leftId),
  );
  const left = track?.items.find((item) => item.id === leftId);
  const right = track?.items.find((item) => item.id === rightId);
  if (!track || !left || !right)
    throw new Error("Both items must be on the same track.");
  if (
    left.asset !== right.asset ||
    right.start !== end(left) ||
    right.sourceStart !== left.sourceStart + left.frames
  )
    throw new Error("Only the two halves of a cut can be joined.");
  return withTrack(timeline, track.id, (items) =>
    items
      .filter((item) => item.id !== rightId)
      .map((item) =>
        item.id === leftId
          ? { ...item, frames: left.frames + right.frames }
          : item,
      ),
  );
}

/**
 * Lays the scenes of a Cinema document end to end on one video track, in
 * scene order. A clip keeps its offset inside its scene; a scene lasts until
 * its last clip ends.
 */
export function timelineFromCinemaDocument(doc: CinemaDocument): Timeline {
  const items: TimelineItem[] = [];
  let sceneStart = 0;
  for (const scene of doc.scenes) {
    scene.clips.forEach((clip, index) => {
      items.push({
        id: `${scene.id}-${index + 1}`.slice(0, 64),
        asset: clip.asset,
        start: sceneStart + clip.start,
        frames: clip.frames,
        sourceStart: 0,
      });
    });
    sceneStart += Math.max(0, ...scene.clips.map((c) => c.start + c.frames));
  }
  return TimelineV1Schema.parse({
    schemaVersion: 1,
    fps: doc.fps,
    tracks: [{ id: "video-1", kind: "video", items }],
  });
}

/** Exact seconds for a frame count; use only where ffmpeg needs seconds. */
export function framesToSeconds(
  frames: number,
  fps: readonly [number, number],
): number {
  return (frames * fps[1]) / fps[0];
}
