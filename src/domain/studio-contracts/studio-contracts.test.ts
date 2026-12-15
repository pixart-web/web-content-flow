import { describe, expect, it } from "vitest";

import {
  cinemaExportReadiness,
  openCinemaDocument,
} from "../cinema/cinema-document";
import {
  openWebsiteDocument,
  websiteExportReadiness,
} from "../website-studio/website-document";
import {
  type AssetManifest,
  type AssetRef,
  canTransition,
  type Job,
  JobSchema,
  publishableOutputs,
  scopedIdempotencyKey,
} from "./studio-contracts";

const sha = (c: string) => c.repeat(64);
const rev1: AssetRef = {
  tenantId: "t1",
  assetId: "asset_1",
  revision: 1,
  sha256: sha("a"),
};
const rev2: AssetRef = { ...rev1, revision: 2, sha256: sha("b") };

describe("Job contract", () => {
  it("allows queue → run → success, error or cancel, and nothing after", () => {
    expect(canTransition("QUEUED", "RUNNING")).toBe(true);
    expect(canTransition("QUEUED", "CANCELLED")).toBe(true);
    expect(canTransition("RUNNING", "SUCCEEDED")).toBe(true);
    expect(canTransition("RUNNING", "FAILED")).toBe(true);
    expect(canTransition("RUNNING", "CANCELLED")).toBe(true);
    expect(canTransition("QUEUED", "SUCCEEDED")).toBe(false);
    expect(canTransition("SUCCEEDED", "RUNNING")).toBe(false);
    expect(canTransition("CANCELLED", "QUEUED")).toBe(false);
  });

  it("publishes outputs only from a complete job", () => {
    const job: Job = JobSchema.parse({
      tenantId: "t1",
      projectId: "p1",
      kind: "cinema.render",
      inputRevision: 3,
      idempotencyKey: "render-p1-rev3",
      status: "FAILED",
      outputs: [rev1],
    });
    expect(publishableOutputs(job)).toEqual([]);
    expect(publishableOutputs({ ...job, status: "SUCCEEDED" })).toEqual([rev1]);
  });

  it("scopes idempotency keys per tenant", () => {
    const a = scopedIdempotencyKey({
      tenantId: "t1",
      idempotencyKey: "same-key",
    });
    const b = scopedIdempotencyKey({
      tenantId: "t2",
      idempotencyKey: "same-key",
    });
    expect(a).not.toBe(b);
  });
});

// Doc 61/62/63 "Teste de integração entre Studios", at the contract level.
// The Core access check and the real asset revisions need persistence and
// are covered when AssetRef revisions land (doc 61, decision D-2).
describe("cross-Studio asset revisions", () => {
  const video = openCinemaDocument({
    schemaVersion: 1,
    fps: [25, 1],
    scenes: [{ id: "s1", clips: [{ asset: "a1", start: 0, frames: 125 }] }],
  });
  const site = openWebsiteDocument({
    schemaVersion: 1,
    pages: [
      {
        id: "home",
        path: "/",
        sections: [{ id: "hero", type: "banner", image: "a1" }],
      },
    ],
  });
  if (video.status !== "ok" || site.status !== "ok")
    throw new Error("fixtures must be valid");

  it("keeps each document on its pinned revision until it is updated", () => {
    const videoManifest: AssetManifest = { a1: rev1 };
    let siteManifest: AssetManifest = { a1: rev1 };

    // A new revision of the image exists; neither document moves by itself.
    expect(cinemaExportReadiness(video.document, videoManifest, "t1")).toEqual({
      ready: true,
      pinned: [rev1],
    });
    expect(websiteExportReadiness(site.document, siteManifest, "t1")).toEqual({
      ready: true,
      pinned: [rev1],
    });

    // Only the banner is updated to revision 2.
    siteManifest = { ...siteManifest, a1: rev2 };
    expect(websiteExportReadiness(site.document, siteManifest, "t1")).toEqual({
      ready: true,
      pinned: [rev2],
    });
    expect(cinemaExportReadiness(video.document, videoManifest, "t1")).toEqual({
      ready: true,
      pinned: [rev1],
    });
  });

  it("refuses an export for another tenant", () => {
    expect(cinemaExportReadiness(video.document, { a1: rev1 }, "t2")).toEqual({
      ready: false,
      missing: [],
      foreign: ["a1"],
    });
    expect(websiteExportReadiness(site.document, { a1: rev1 }, "t2")).toEqual({
      ready: false,
      missing: [],
      foreign: ["a1"],
    });
  });
});
