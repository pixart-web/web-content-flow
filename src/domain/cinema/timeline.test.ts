import { describe, expect, it } from "vitest";

import { CinemaDocumentV1Schema } from "./cinema-document";
import {
  appendItem,
  framesToSeconds,
  joinItems,
  splitItem,
  timelineFrames,
  timelineFromCinemaDocument,
  TimelineV1Schema,
  trackGaps,
} from "./timeline";

const empty = TimelineV1Schema.parse({
  schemaVersion: 1,
  fps: [25, 1],
  tracks: [
    { id: "video-1", kind: "video", items: [] },
    { id: "audio-1", kind: "audio", items: [] },
  ],
});

describe("CS-A2 timeline", () => {
  it("acceptance: two 125-frame clips at 25 fps give 250 frames, no gaps, and a cut can be undone", () => {
    const joined = appendItem(
      appendItem(empty, "video-1", { id: "a", asset: "clip-a", frames: 125 }),
      "video-1",
      { id: "b", asset: "clip-b", frames: 125 },
    );
    expect(timelineFrames(joined)).toBe(250);
    expect(trackGaps(joined, "video-1")).toEqual([]);
    expect(framesToSeconds(timelineFrames(joined), joined.fps)).toBe(10);

    const cut = splitItem(joined, "a", 50, "a-2");
    const halves = cut.tracks[0]!.items;
    expect(halves.map((i) => [i.id, i.start, i.frames, i.sourceStart])).toEqual(
      [
        ["a", 0, 50, 0],
        ["a-2", 50, 75, 50],
        ["b", 125, 125, 0],
      ],
    );
    expect(timelineFrames(cut)).toBe(250);
    expect(trackGaps(cut, "video-1")).toEqual([]);

    expect(joinItems(cut, "a", "a-2")).toEqual(joined);
  });

  it("uses half-open intervals: an item ending at 125 does not overlap one starting at 125", () => {
    expect(() =>
      TimelineV1Schema.parse({
        ...empty,
        tracks: [
          {
            id: "video-1",
            kind: "video",
            items: [
              { id: "a", asset: "x", start: 0, frames: 125, sourceStart: 0 },
              { id: "b", asset: "y", start: 125, frames: 10, sourceStart: 0 },
            ],
          },
        ],
      }),
    ).not.toThrow();
    expect(
      TimelineV1Schema.safeParse({
        ...empty,
        tracks: [
          {
            id: "video-1",
            kind: "video",
            items: [
              { id: "a", asset: "x", start: 0, frames: 125, sourceStart: 0 },
              { id: "b", asset: "y", start: 124, frames: 10, sourceStart: 0 },
            ],
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("allows overlap across tracks (layers) but rejects fractional frames and duplicate ids", () => {
    const layered = appendItem(
      appendItem(empty, "video-1", { id: "v", asset: "clip", frames: 100 }),
      "audio-1",
      { id: "m", asset: "music", frames: 100 },
    );
    expect(timelineFrames(layered)).toBe(100);
    expect(
      TimelineV1Schema.safeParse({
        ...empty,
        tracks: [
          {
            id: "video-1",
            kind: "video",
            items: [
              { id: "a", asset: "x", start: 0, frames: 12.5, sourceStart: 0 },
            ],
          },
        ],
      }).success,
    ).toBe(false);
    expect(() =>
      appendItem(layered, "video-1", { id: "m", asset: "x", frames: 1 }),
    ).toThrow();
  });

  it("reports gaps and refuses cuts outside an item or joins that are not a cut", () => {
    const spaced = TimelineV1Schema.parse({
      ...empty,
      tracks: [
        {
          id: "video-1",
          kind: "video",
          items: [
            { id: "a", asset: "x", start: 10, frames: 20, sourceStart: 0 },
            { id: "b", asset: "x", start: 40, frames: 5, sourceStart: 20 },
          ],
        },
      ],
    });
    expect(trackGaps(spaced, "video-1")).toEqual([
      [0, 10],
      [30, 40],
    ]);
    expect(() => splitItem(spaced, "a", 10, "a-2")).toThrow();
    expect(() => splitItem(spaced, "a", 30, "a-2")).toThrow();
    expect(() => joinItems(spaced, "a", "b")).toThrow();
  });

  it("never modifies the timeline it is given", () => {
    const before = structuredClone(empty);
    appendItem(empty, "video-1", { id: "a", asset: "x", frames: 5 });
    expect(empty).toEqual(before);
  });

  it("keeps NTSC rates exact and lays Cinema scenes end to end", () => {
    expect(framesToSeconds(30_000, [30_000, 1001])).toBe(1001);
    const doc = CinemaDocumentV1Schema.parse({
      schemaVersion: 1,
      fps: [24, 1],
      scenes: [
        {
          id: "s1",
          clips: [
            { asset: "a", start: 0, frames: 48 },
            { asset: "b", start: 48, frames: 24 },
          ],
        },
        { id: "s2", clips: [{ asset: "c", start: 0, frames: 24 }] },
      ],
    });
    const timeline = timelineFromCinemaDocument(doc);
    expect(timeline.tracks[0]!.items.map((i) => [i.asset, i.start])).toEqual([
      ["a", 0],
      ["b", 48],
      ["c", 72],
    ]);
    expect(timelineFrames(timeline)).toBe(96);
    expect(trackGaps(timeline, "video-1")).toEqual([]);
  });
});
