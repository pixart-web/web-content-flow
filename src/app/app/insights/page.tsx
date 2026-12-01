import Link from "next/link";

import {
  changeLabel,
  type Comparison,
  PERIOD_OPTIONS,
  parsePeriod,
} from "@/domain/insights/periods";
import {
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
} from "@/domain/workflow/content-workflow";
import { STUDIO_MODULES } from "@/features/studio/studio-modules";
import styles from "@/features/insights/insights.module.css";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { getInsights } from "@/server/services/insights-service";

const MODULE_LABEL = Object.fromEntries(
  STUDIO_MODULES.map((entry) => [entry.module, entry.label]),
);
const KIND_LABEL = {
  status: "Workflow",
  generated: "Generated",
  edited: "Edited",
  restored: "Restored",
  brand: "Brand",
  knowledge: "Knowledge",
  "job-failed": "Failed",
  project: "Project",
} as const;

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? 100 / (values.length - 1) : 100;
  const points = values
    .map((value, index) => `${index * step},${30 - (value / max) * 28}`)
    .join(" ");
  return (
    <svg
      aria-hidden
      className={styles.spark}
      preserveAspectRatio="none"
      viewBox="0 0 100 32"
    >
      <polyline
        fill="none"
        points={points}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Metric({
  label,
  comparison,
  className,
}: {
  label: string;
  comparison: Comparison;
  className?: string | undefined;
}) {
  return (
    <div className={`${styles.card} ${className ?? ""}`}>
      <p className={styles.label}>{label}</p>
      <p className={styles.number}>{comparison.current}</p>
      <p className={styles.change}>{changeLabel(comparison)}</p>
    </div>
  );
}

// Analytics & Reporting: production, approvals and AI use, from this
// workspace's own data, with the previous period for comparison.
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const user = await requireUser("/app/insights");
  const days = parsePeriod(raw.period);
  const projectId = typeof raw.project === "string" ? raw.project : undefined;
  const insights = await getInsights(getPrisma(), {
    userId: user.id,
    projectId,
    days,
  });
  const totalItems = WORKFLOW_STATUSES.reduce(
    (total, status) => total + insights.byStatus[status],
    0,
  );
  const scope = projectId
    ? insights.projects.find((project) => project.id === projectId)
    : undefined;
  const query = (next: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { period: String(days), project: projectId, ...next };
    for (const [key, value] of Object.entries(merged))
      if (value) params.set(key, value);
    return `?${params.toString()}`;
  };
  const dateTime = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div className="mx-auto max-w-7xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-secondary text-sm">
            {scope ? scope.name : "All projects"} · last {days} days
          </p>
          <h1 className="font-display mt-1 text-4xl font-semibold tracking-tight">
            Insights
          </h1>
          <p className="text-secondary mt-2 max-w-prose">
            Production, approvals and AI use, compared with the previous {days}{" "}
            days. Computed from this workspace only.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Period" className="flex gap-1">
            {PERIOD_OPTIONS.map((option) => (
              <Link
                aria-current={option === days ? "page" : undefined}
                className={`rounded-control min-h-11 px-3 text-sm leading-[2.75rem] font-semibold ${
                  option === days
                    ? "bg-action-primary text-inverse"
                    : "border-strong bg-surface hover:bg-surface-subtle border"
                }`}
                href={query({ period: String(option) })}
                key={option}
              >
                {option} days
              </Link>
            ))}
          </nav>
          <a
            className="border-strong bg-surface hover:bg-surface-subtle rounded-control inline-flex min-h-11 items-center border px-4 text-sm font-semibold"
            href={`/app/insights/export${query({})}`}
          >
            Export CSV
          </a>
        </div>
      </header>

      {insights.projects.length > 1 ? (
        <nav aria-label="Project" className="mt-6 flex flex-wrap gap-2">
          <Link
            aria-current={!projectId ? "page" : undefined}
            className={`rounded-pill px-3 py-1 text-sm font-semibold ${!projectId ? "bg-surface-selected" : "border-default border"}`}
            href={query({ project: "" })}
          >
            All projects
          </Link>
          {insights.projects.map((project) => (
            <Link
              aria-current={project.id === projectId ? "page" : undefined}
              className={`rounded-pill px-3 py-1 text-sm font-semibold ${project.id === projectId ? "bg-surface-selected" : "border-default border"}`}
              href={query({ project: project.id })}
              key={project.id}
            >
              {project.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className={styles.grid}>
        <div className={`${styles.card} ${styles.hero} ${styles.span6}`}>
          <p className={styles.label}>Content created</p>
          <p className={styles.number}>{insights.created.current}</p>
          <p className={styles.change}>{changeLabel(insights.created)}</p>
          <Sparkline values={insights.createdDaily} />
        </div>
        <Metric
          className={styles.span3}
          comparison={insights.approved}
          label="Approved"
        />
        <Metric
          className={styles.span3}
          comparison={insights.published}
          label="Published"
        />

        <section
          aria-labelledby="pipeline"
          className={`${styles.card} ${styles.span7}`}
        >
          <h2 className={styles.label} id="pipeline">
            Pipeline · {totalItems} pieces
          </h2>
          <ul className="mt-4 space-y-3">
            {WORKFLOW_STATUSES.map((status) => (
              <li key={status}>
                <div className="flex justify-between text-sm">
                  <span className="font-semibold">
                    {WORKFLOW_LABELS[status]}
                  </span>
                  <span className="text-secondary">
                    {insights.byStatus[status]}
                  </span>
                </div>
                <div className={styles.bar}>
                  <div
                    className={styles.barFill}
                    style={{
                      width: `${totalItems ? (insights.byStatus[status] / totalItems) * 100 : 0}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="waiting"
          className={`${styles.card} ${styles.span5}`}
        >
          <h2 className={styles.label} id="waiting">
            Waiting for your approval
          </h2>
          {insights.waiting.length === 0 ? (
            <p className="text-secondary mt-4 text-sm">
              Nothing waiting. New content lands here for review.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {insights.waiting.map((item) => (
                <li key={item.id}>
                  <Link
                    className="font-semibold hover:underline"
                    href={`/app/projects/${item.projectId}/content/${item.module.toLocaleLowerCase()}/${item.id}`}
                  >
                    {item.title}
                  </Link>
                  <span className="text-secondary text-sm">
                    {" "}
                    · {MODULE_LABEL[item.module] ?? item.module} ·{" "}
                    {item.projectName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="ai"
          className={`${styles.card} ${styles.span4}`}
        >
          <h2 className={styles.label} id="ai">
            AI use
          </h2>
          <p className={styles.number}>{insights.ai.runs}</p>
          <p className={styles.change}>
            model runs · {insights.ai.localRuns} on this computer ·{" "}
            {insights.ai.cloudRuns} cloud · {insights.ai.mockRuns} mock
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-secondary">Tokens</dt>
              <dd className="font-semibold">
                {insights.ai.tokens.toLocaleString("en-GB")}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Median time</dt>
              <dd className="font-semibold">
                {insights.ai.medianLatencyMs === null
                  ? "—"
                  : `${Math.round(insights.ai.medianLatencyMs / 1000)} s`}
              </dd>
            </div>
            <div>
              <dt className="text-secondary">Failed jobs</dt>
              <dd className="font-semibold">{insights.failedGenerations}</dd>
            </div>
            <div>
              <dt className="text-secondary">Cloud cost</dt>
              <dd className="font-semibold">
                {insights.ai.estimatedCost
                  ? `${insights.ai.estimatedCost.amount.toFixed(2)} ${insights.ai.estimatedCost.currency}`
                  : "None"}
              </dd>
            </div>
          </dl>
        </section>

        <section
          aria-labelledby="modules"
          className={`${styles.card} ${styles.span4}`}
        >
          <h2 className={styles.label} id="modules">
            By module
          </h2>
          {insights.byModule.length === 0 ? (
            <p className="text-secondary mt-4 text-sm">No content yet.</p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm">
              {insights.byModule.map((entry) => (
                <li className="flex justify-between" key={entry.module}>
                  <span>{MODULE_LABEL[entry.module] ?? entry.module}</span>
                  <span className="font-semibold">{entry.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="models"
          className={`${styles.card} ${styles.span4}`}
        >
          <h2 className={styles.label} id="models">
            Models used
          </h2>
          {insights.ai.models.length === 0 ? (
            <p className="text-secondary mt-4 text-sm">
              No model runs in this period.
            </p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm">
              {insights.ai.models.map((entry) => (
                <li className="flex justify-between gap-3" key={entry.model}>
                  <span className="truncate">{entry.model}</span>
                  <span className="font-semibold">{entry.runs}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!projectId ? (
          <section
            aria-labelledby="projects"
            className={`${styles.card} ${styles.span8}`}
          >
            <h2 className={styles.label} id="projects">
              Projects
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-secondary">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Project</th>
                    <th className="py-2 pr-3 font-semibold">Pieces</th>
                    <th className="py-2 pr-3 font-semibold">In review</th>
                    <th className="py-2 pr-3 font-semibold">Approved</th>
                    <th className="py-2 pr-3 font-semibold">Published</th>
                    <th className="py-2 font-semibold">Last activity</th>
                  </tr>
                </thead>
                <tbody>
                  {insights.projects.map((project) => (
                    <tr className="border-default border-t" key={project.id}>
                      <td className="py-2 pr-3">
                        <Link
                          className="font-semibold hover:underline"
                          href={`/app/projects/${project.id}/board`}
                        >
                          {project.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{project.items}</td>
                      <td className="py-2 pr-3">{project.waiting}</td>
                      <td className="py-2 pr-3">{project.approved}</td>
                      <td className="py-2 pr-3">{project.published}</td>
                      <td className="text-secondary py-2">
                        {dateTime.format(project.lastActivity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        <section
          aria-labelledby="activity"
          className={`${styles.card} ${projectId ? styles.span8 : styles.span4}`}
        >
          <h2 className={styles.label} id="activity">
            Activity
          </h2>
          {insights.activity.length === 0 ? (
            <p className="text-secondary mt-4 text-sm">
              No activity in this period.
            </p>
          ) : (
            <ol className="mt-4 max-h-[28rem] space-y-3 overflow-y-auto pr-1 text-sm">
              {insights.activity.map((entry) => (
                <li key={entry.id}>
                  <p className="text-secondary text-xs">
                    {KIND_LABEL[entry.kind]} · {dateTime.format(entry.at)}
                    {!projectId ? ` · ${entry.projectName}` : ""}
                  </p>
                  {entry.href ? (
                    <Link className="hover:underline" href={entry.href}>
                      {entry.summary}
                    </Link>
                  ) : (
                    <p>{entry.summary}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
