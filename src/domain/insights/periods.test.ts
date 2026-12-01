import { describe, expect, it } from "vitest";

import {
  changeLabel,
  compare,
  dailyBuckets,
  parsePeriod,
  periodWindows,
  toCsv,
} from "./periods";

describe("insights periods", () => {
  it("parses the period with a 30-day default", () => {
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod("12")).toBe(30);
    expect(parsePeriod(undefined)).toBe(30);
  });

  it("builds adjacent windows of the same length", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    const { currentStart, previousStart } = periodWindows(7, now);
    expect(currentStart.toISOString()).toBe("2026-11-23T12:00:00.000Z");
    expect(previousStart.toISOString()).toBe("2026-11-16T12:00:00.000Z");
  });

  it("compares periods", () => {
    expect(compare(15, 10).change).toBe(50);
    expect(changeLabel(compare(15, 10))).toBe("+50% vs previous");
    expect(changeLabel(compare(3, 0))).toBe("New this period");
    expect(changeLabel(compare(0, 0))).toBe("No activity");
  });

  it("buckets dates by day", () => {
    const now = new Date("2026-11-30T12:00:00Z");
    expect(
      dailyBuckets(
        [
          new Date("2026-11-30T01:00:00Z"),
          new Date("2026-11-29T23:00:00Z"),
          new Date("2026-11-29T01:00:00Z"),
          new Date("2026-10-01T01:00:00Z"),
        ],
        3,
        now,
      ),
    ).toEqual([0, 2, 1]);
  });

  it("writes CSV safely", () => {
    expect(toCsv([["a", "=SUM(1)", 'say "hi"', null, 3]])).toBe(
      `a,'=SUM(1),"say ""hi""",,3\n`,
    );
  });
});
