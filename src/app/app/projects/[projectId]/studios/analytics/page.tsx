import {
  dedupeEvents,
  metrics,
  type RawEvent,
  reconcile,
} from "@/domain/analytics/reconcile";
import {
  Check,
  field,
  Panel,
  primaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";

const SAMPLE = `id,type,subject,at,value,source
o-1,order,c1,2026-12-01T10:00:00Z,20.50,shop
o-1,order,c1,2026-12-01T10:00:03Z,20.50,shop
o-2,order,c2,2026-12-01T11:00:00Z,9.50,shop
,click,cta,2026-12-01T10:00:00.000Z,,site
,click,cta,2026-12-01T10:00:00.400Z,,site
,click,cta,2026-12-01T10:00:05.000Z,,site`;

export default async function AnalyticsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project } = await requireProjectOwner(projectId);
  const csv = typeof query.events === "string" ? query.events : SAMPLE;
  const knownText =
    typeof query.known === "string" ? query.known : "order = 2 : 30\nclick = 3";
  const windowMs = Math.min(
    60_000,
    Math.max(
      0,
      Number(typeof query.window === "string" ? query.window : 2000) || 0,
    ),
  );
  const problems: string[] = [];
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const cols = (header ?? "").split(",").map((c) => c.trim().toLowerCase());
  const events: RawEvent[] = rows.flatMap((line) => {
    const cell = (name: string) =>
      line.split(",")[cols.indexOf(name)]?.trim() ?? "";
    if (!cell("type") || Number.isNaN(Date.parse(cell("at")))) {
      problems.push(`Skipped “${line}”.`);
      return [];
    }
    return [
      {
        ...(cell("id") ? { id: cell("id") } : {}),
        type: cell("type"),
        subject: cell("subject"),
        at: new Date(cell("at")).toISOString(),
        ...(cell("value") ? { value: Number(cell("value")) } : {}),
        source: cell("source") || "unknown",
      },
    ];
  });
  const known = Object.fromEntries(
    knownText
      .split("\n")
      .map((line) =>
        /^\s*([\w.-]+)\s*=\s*(\d+)\s*(?::\s*([\d.]+))?\s*$/.exec(line),
      )
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => [
        m[1]!,
        { count: Number(m[2]), ...(m[3] ? { value: Number(m[3]) } : {}) },
      ]),
  );
  const { events: kept, repeated } = dedupeEvents(events, windowMs);
  const measured = metrics(kept);
  const report = reconcile(measured, known);
  const naive = reconcile(metrics(events), known);
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="38"
        projectId={projectId}
        projectName={project.name}
        title="Metrics reconciliation"
      >
        Raw events lose their repeats first: the same id counts once, and an
        event without an id counts once within the time window. The metrics are
        then compared with figures you trust, such as the shop&apos;s order
        report.
      </StudioHeader>
      <form className="mt-6 grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold sm:col-span-2">
          Events (CSV)
          <textarea
            className={`${field} font-mono text-xs`}
            defaultValue={csv}
            name="events"
            rows={8}
          />
        </label>
        <div className="grid content-start gap-3">
          <label className="text-sm font-semibold">
            Known figures: type = count : value
            <textarea
              className={`${field} font-mono text-xs`}
              defaultValue={knownText}
              name="known"
              rows={3}
            />
          </label>
          <label className="text-sm font-semibold">
            Repeat window (ms)
            <input
              className={field}
              defaultValue={windowMs}
              name="window"
              type="number"
            />
          </label>
          <button className={primaryButton}>Reconcile</button>
        </div>
      </form>
      {problems.length ? (
        <p className="text-warning mt-2 text-sm">{problems.join(" ")}</p>
      ) : null}
      <Panel
        title={`${events.length} events read, ${repeated} repeated left out`}
      >
        <table className="w-full text-sm">
          <thead className="text-secondary text-left">
            <tr>
              <th className="py-1">Metric</th>
              <th>Measured</th>
              <th>Known</th>
              <th>Without removing repeats</th>
            </tr>
          </thead>
          <tbody>
            {report.map((row, i) => (
              <tr className="border-default border-t" key={row.type}>
                <td className="py-1 font-semibold">{row.type}</td>
                <td>
                  {row.measured.count}
                  {row.expected.value !== undefined
                    ? ` · ${row.measured.value}`
                    : ""}
                </td>
                <td>
                  {row.expected.count}
                  {row.expected.value !== undefined
                    ? ` · ${row.expected.value}`
                    : ""}
                </td>
                <td className="text-secondary">
                  {naive[i]!.measured.count}
                  {row.expected.value !== undefined
                    ? ` · ${naive[i]!.measured.value}`
                    : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-3 space-y-1">
          {report.map((row) => (
            <Check key={row.type} ok={row.matches}>
              {row.type}:{" "}
              {row.matches
                ? "matches the known figure"
                : `differs by ${row.countDiff > 0 ? "+" : ""}${row.countDiff}${row.valueDiff ? ` and ${row.valueDiff > 0 ? "+" : ""}${row.valueDiff} in value` : ""}`}
            </Check>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
