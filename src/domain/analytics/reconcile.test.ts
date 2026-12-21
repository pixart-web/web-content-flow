import { describe, expect, it } from "vitest";

import { dedupeEvents, metrics, reconcile } from "./reconcile";

describe("analytics reconciliation (fase 38)", () => {
  it("excludes repeated events and reconciles with known figures", () => {
    const events = [
      {
        id: "o-1",
        type: "order",
        subject: "c1",
        at: "2026-12-01T10:00:00Z",
        value: 20.5,
        source: "shop",
      },
      {
        id: "o-1",
        type: "order",
        subject: "c1",
        at: "2026-12-01T10:00:03Z",
        value: 20.5,
        source: "shop",
      },
      {
        id: "o-2",
        type: "order",
        subject: "c2",
        at: "2026-12-01T11:00:00Z",
        value: 9.5,
        source: "shop",
      },
      {
        type: "click",
        subject: "cta",
        at: "2026-12-01T10:00:00.000Z",
        source: "site",
      },
      {
        type: "click",
        subject: "cta",
        at: "2026-12-01T10:00:00.400Z",
        source: "site",
      },
      {
        type: "click",
        subject: "cta",
        at: "2026-12-01T10:00:05.000Z",
        source: "site",
      },
    ];
    const { events: kept, repeated } = dedupeEvents(events);
    expect(repeated).toBe(2);
    const m = metrics(kept);
    expect(m).toEqual({
      order: { count: 2, value: 30 },
      click: { count: 2, value: 0 },
    });
    const report = reconcile(m, {
      order: { count: 2, value: 30 },
      click: { count: 3 },
    });
    expect(report.map((r) => [r.type, r.matches, r.countDiff])).toEqual([
      ["order", true, 0],
      ["click", false, -1],
    ]);
    // Without dedupe the orders would not reconcile.
    expect(
      reconcile(metrics(events), { order: { count: 2, value: 30 } })[0]!
        .matches,
    ).toBe(false);
  });
});
