import { describe, expect, it } from "vitest";

import type { AssetManifest } from "../studio-contracts/studio-contracts";
import {
  cinemaExportReadiness,
  openCinemaDocument,
  reorderScenes,
  serializeCinemaDocument,
  type CinemaDocument,
} from "./cinema-document";

const sha = (c: string) => c.repeat(64);

// The minimal example from docs/technical/62.
const minimal = {
  schemaVersion: 1,
  fps: [25, 1],
  scenes: [{ id: "s1", clips: [{ asset: "a1", start: 0, frames: 125 }] }],
};

const threeScenes: CinemaDocument = {
  schemaVersion: 1,
  fps: [25, 1],
  scenes: [
    { id: "s1", clips: [{ asset: "a1", start: 0, frames: 125 }] },
    { id: "s2", clips: [{ asset: "a2", start: 0, frames: 50 }] },
    { id: "s3", clips: [] },
  ],
};

describe("CS-A1 cinema document", () => {
  it("accepts the minimal example from the architecture document", () => {
    expect(openCinemaDocument(minimal).status).toBe("ok");
  });

  it("reorders three scenes, saves and reopens with the same order and references", () => {
    const reordered = reorderScenes(threeScenes, ["s3", "s1", "s2"]);
    const reopened = openCinemaDocument(
      JSON.parse(serializeCinemaDocument(reordered)),
    );
    expect(reopened).toEqual({ status: "ok", document: reordered });
    if (reopened.status !== "ok") throw new Error("unreachable");
    expect(reopened.document.scenes.map((s) => s.id)).toEqual([
      "s3",
      "s1",
      "s2",
    ]);
    expect(reopened.document.scenes[1]!.clips[0]!.asset).toBe("a1");
    // The original is never modified.
    expect(threeScenes.scenes.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("rejects duplicate scene ids", () => {
    const result = openCinemaDocument({
      ...minimal,
      scenes: [
        { id: "s1", clips: [] },
        { id: "s1", clips: [] },
      ],
    });
    expect(result.status).toBe("invalid");
    if (result.status === "invalid")
      expect(result.issues.join()).toMatch(/Duplicate scene id "s1"/);
  });

  it("rejects an order that drops, repeats or invents a scene", () => {
    expect(() => reorderScenes(threeScenes, ["s1", "s2"])).toThrow();
    expect(() => reorderScenes(threeScenes, ["s1", "s1", "s2"])).toThrow();
    expect(() => reorderScenes(threeScenes, ["s1", "s2", "s9"])).toThrow();
  });

  it("rejects fractional frames and non-rational frame rates", () => {
    expect(
      openCinemaDocument({
        ...minimal,
        scenes: [{ id: "s1", clips: [{ asset: "a1", start: 0, frames: 1.5 }] }],
      }).status,
    ).toBe("invalid");
    expect(openCinemaDocument({ ...minimal, fps: [29.97, 1] }).status).toBe(
      "invalid",
    );
  });

  it("keeps an unknown version untouched and reports it", () => {
    const future = { schemaVersion: 2, timeline: { tracks: [] } };
    const result = openCinemaDocument(future);
    expect(result).toEqual({
      status: "unsupported_version",
      version: 2,
      raw: future,
    });
  });

  it("blocks export while a referenced asset is missing", () => {
    const parsed = openCinemaDocument(minimal);
    if (parsed.status !== "ok") throw new Error("unreachable");
    expect(cinemaExportReadiness(parsed.document, {}, "t1")).toEqual({
      ready: false,
      missing: ["a1"],
      foreign: [],
    });
    const manifest: AssetManifest = {
      a1: { tenantId: "t1", assetId: "asset_1", revision: 1, sha256: sha("a") },
    };
    expect(cinemaExportReadiness(parsed.document, manifest, "t1")).toEqual({
      ready: true,
      pinned: [manifest.a1],
    });
  });
});
