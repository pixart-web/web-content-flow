// Fase 38 (Analytics & BI): metrics from raw events, with repeated events
// (same id, or the same action within the dedupe window) counted once, and
// a reconciliation against figures known from another source.

export type RawEvent = Readonly<{
  id?: string;
  type: string;
  subject: string;
  at: string;
  value?: number;
  source: string;
}>;

export function dedupeEvents(events: readonly RawEvent[], windowMs = 2000) {
  const byId = new Set<string>();
  const last = new Map<string, number>();
  const kept: RawEvent[] = [];
  let repeated = 0;
  for (const event of [...events].sort((a, b) => a.at.localeCompare(b.at))) {
    if (event.id && byId.has(event.id)) {
      repeated += 1;
      continue;
    }
    const key = `${event.type}|${event.subject}|${event.source}`;
    const time = Date.parse(event.at);
    const previous = last.get(key);
    if (!event.id && previous !== undefined && time - previous < windowMs) {
      repeated += 1;
      continue;
    }
    if (event.id) byId.add(event.id);
    last.set(key, time);
    kept.push(event);
  }
  return { events: kept, repeated };
}

export function metrics(events: readonly RawEvent[]) {
  const out: Record<string, { count: number; value: number }> = {};
  for (const event of events) {
    const entry = (out[event.type] ??= { count: 0, value: 0 });
    entry.count += 1;
    entry.value += event.value ?? 0;
  }
  return out;
}

export function reconcile(
  measured: Record<string, { count: number; value: number }>,
  known: Record<string, { count: number; value?: number }>,
  tolerance = 0,
) {
  return Object.entries(known).map(([type, expected]) => {
    const got = measured[type] ?? { count: 0, value: 0 };
    const countDiff = got.count - expected.count;
    const valueDiff =
      expected.value === undefined
        ? 0
        : Math.round((got.value - expected.value) * 100) / 100;
    return {
      type,
      expected,
      measured: got,
      countDiff,
      valueDiff,
      matches:
        Math.abs(countDiff) <= tolerance && Math.abs(valueDiff) <= tolerance,
    };
  });
}
