// Analytics: period windows and comparisons, pure so they are testable.

export type PeriodDays = 7 | 30 | 90;
export const PERIOD_OPTIONS: readonly PeriodDays[] = [7, 30, 90];

export function parsePeriod(value: unknown): PeriodDays {
  const number = Number(value);
  return (PERIOD_OPTIONS as readonly number[]).includes(number)
    ? (number as PeriodDays)
    : 30;
}

/** The current window [start, now) and the one before it, same length. */
export function periodWindows(days: PeriodDays, now: Date) {
  const length = days * 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - length);
  const previousStart = new Date(currentStart.getTime() - length);
  return { currentStart, previousStart, now };
}

export type Comparison = {
  current: number;
  previous: number;
  /** Relative change in percent; null when there is nothing to compare. */
  change: number | null;
};

export function compare(current: number, previous: number): Comparison {
  return {
    current,
    previous,
    change:
      previous === 0
        ? null
        : Math.round(((current - previous) / previous) * 100),
  };
}

export function changeLabel(comparison: Comparison): string {
  if (comparison.change === null)
    return comparison.current === 0 ? "No activity" : "New this period";
  if (comparison.change === 0) return "Same as before";
  return `${comparison.change > 0 ? "+" : ""}${comparison.change}% vs previous`;
}

/** Counts per day for a sparkline, oldest first, `days` entries. */
export function dailyBuckets(dates: Date[], days: number, now: Date): number[] {
  const buckets = Array.from({ length: days }, () => 0);
  const end = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  for (const date of dates) {
    const day = Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
    );
    const index = days - 1 - Math.round((end - day) / 86_400_000);
    if (index >= 0 && index < days) buckets[index]! += 1;
  }
  return buckets;
}

export function toCsv(rows: (string | number | null)[][]): string {
  return `${rows
    .map((row) =>
      row
        .map((cell) => {
          const text = cell === null ? "" : String(cell);
          // Neutralise spreadsheet formulas and quote when needed.
          const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
          return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
        })
        .join(","),
    )
    .join("\n")}\n`;
}
