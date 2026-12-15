import { describe, expect, it } from "vitest";

import { easterSunday, keyDatesBetween } from "./key-dates";

describe("key dates", () => {
  it("computes Easter Sunday", () => {
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2027)).toBe("2027-03-28");
  });

  it("lists Portuguese dates in a period, sorted", () => {
    const dates = keyDatesBetween("PT", "2027-05-01", "2027-06-30");
    expect(dates.map((d) => d.name)).toEqual(
      expect.arrayContaining([
        "Labour Day",
        "Mother's Day",
        "Portugal Day",
        "Corpus Christi",
      ]),
    );
    expect(dates.find((d) => d.name === "Mother's Day")?.date).toBe(
      "2027-05-02",
    );
    expect(dates.find((d) => d.name === "Corpus Christi")?.date).toBe(
      "2027-05-27",
    );
    const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date));
    expect(dates).toEqual(sorted);
  });

  it("applies nth-weekday rules", () => {
    const us = keyDatesBetween("US", "2026-11-01", "2026-11-30");
    expect(us.find((d) => d.name === "Thanksgiving")?.date).toBe("2026-11-26");
    expect(us.find((d) => d.name === "Black Friday")?.date).toBe("2026-11-27");
    const gb = keyDatesBetween("GB", "2026-05-01", "2026-05-31");
    expect(gb.find((d) => d.name === "Spring bank holiday")?.date).toBe(
      "2026-05-25",
    );
  });

  it("spans year boundaries and rejects inverted ranges", () => {
    const span = keyDatesBetween("PT", "2026-12-20", "2027-01-05");
    expect(span.map((d) => d.date)).toContain("2027-01-01");
    expect(span.map((d) => d.date)).toContain("2026-12-25");
    expect(keyDatesBetween("PT", "2027-01-05", "2026-12-20")).toEqual([]);
  });
});
