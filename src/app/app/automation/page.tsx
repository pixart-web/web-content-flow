import Link from "next/link";

import {
  TASK_FREQUENCIES,
  TASK_KINDS,
  type TaskFrequency,
  type TaskKind,
} from "@/domain/automation/automation";
import { requireUser } from "@/server/auth/require-user";
import { projectRecommendations } from "@/server/automation/recommendation-service";
import { WAITING } from "@/server/automation/scheduler";
import { getPrisma } from "@/server/db/prisma";
import { getWordPressSettings } from "@/server/wordpress/wordpress-settings";

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});
const PRIORITY_LABEL = { high: "Now", medium: "Soon", low: "When you can" };

// Automation overview across projects: recommendations, scheduled tasks and
// rules. Each project's own Workflow tab is where they are edited.
export default async function AutomationPage() {
  const user = await requireUser("/app/automation");
  const prisma = getPrisma();
  const [projects, tasks, rules, wordpress] = await Promise.all([
    prisma.project.findMany({
      where: { userId: user.id },
      select: { id: true, name: true },
      orderBy: { updatedAt: "desc" },
      take: 20,
    }),
    prisma.scheduledTask.findMany({
      where: { project: { userId: user.id } },
      include: { project: { select: { name: true } } },
      orderBy: { nextRunAt: "asc" },
      take: 50,
    }),
    prisma.workflowRule.groupBy({
      by: ["projectId"],
      where: { project: { userId: user.id }, enabled: true },
      _count: { _all: true },
    }),
    getWordPressSettings(prisma, user.id),
  ]);
  const ruleCount = Object.fromEntries(
    rules.map((row) => [row.projectId, row._count._all]),
  );
  const advice = (
    await Promise.all(
      projects.map(async (project) => ({
        project,
        items: await projectRecommendations(prisma, {
          userId: user.id,
          projectId: project.id,
          wordpressConnected: wordpress.configured,
        }),
      })),
    )
  ).filter((entry) => entry.items.length);
  return (
    <div className="max-w-5xl">
      <header>
        <h1 className="font-display text-3xl font-semibold">Automation</h1>
        <p className="text-secondary mt-3 max-w-prose">
          Recommendations from your projects&apos; own data, and the work the
          background worker runs for you. Rules and tasks are set up in each
          project&apos;s Workflow tab.
        </p>
      </header>

      <section aria-labelledby="advice-heading" className="mt-8">
        <h2 className="font-display text-xl font-semibold" id="advice-heading">
          Recommendations
        </h2>
        {advice.length ? (
          <div className="mt-4 grid gap-4">
            {advice.map(({ project, items }) => (
              <section
                aria-label={project.name}
                className="border-default bg-surface rounded-card border p-4"
                key={project.id}
              >
                <h3 className="font-semibold">{project.name}</h3>
                <ul className="mt-2 grid gap-2">
                  {items.map((item) => (
                    <li className="text-sm" key={item.id}>
                      <span
                        className={`mr-2 text-xs font-semibold uppercase ${item.priority === "high" ? "text-error" : "text-secondary"}`}
                      >
                        {PRIORITY_LABEL[item.priority]}
                      </span>
                      <Link
                        className="text-link font-semibold underline underline-offset-2"
                        href={item.href}
                      >
                        {item.title}
                      </Link>
                      <span className="text-secondary"> — {item.detail}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <p className="text-secondary mt-3 text-sm">
            Nothing to recommend right now.
          </p>
        )}
      </section>

      <section aria-labelledby="tasks-overview" className="mt-10">
        <h2 className="font-display text-xl font-semibold" id="tasks-overview">
          Scheduled tasks
        </h2>
        {tasks.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-secondary">
                <tr>
                  <th className="py-2 pr-4 font-semibold" scope="col">
                    Task
                  </th>
                  <th className="py-2 pr-4 font-semibold" scope="col">
                    Project
                  </th>
                  <th className="py-2 pr-4 font-semibold" scope="col">
                    When
                  </th>
                  <th className="py-2 font-semibold" scope="col">
                    Last run
                  </th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr className="border-default border-t" key={task.id}>
                    <td className="py-2 pr-4">
                      <Link
                        className="text-link font-semibold underline underline-offset-2"
                        href={`/app/projects/${task.projectId}/workflow`}
                      >
                        {task.name}
                      </Link>
                      <span className="text-secondary block text-xs">
                        {TASK_KINDS[task.kind as TaskKind] ?? task.kind}
                      </span>
                    </td>
                    <td className="py-2 pr-4">{task.project.name}</td>
                    <td className="py-2 pr-4">
                      {!task.enabled
                        ? "Paused"
                        : task.nextRunAt.getTime() === WAITING.getTime()
                          ? "After another task"
                          : `${TASK_FREQUENCIES[task.frequency as TaskFrequency]} · next ${when.format(task.nextRunAt)} UTC`}
                    </td>
                    <td
                      className={`py-2 ${task.lastStatus === "FAILED" ? "text-error" : ""}`}
                    >
                      {task.lastRunAt
                        ? `${when.format(task.lastRunAt)} · ${task.lastStatus?.toLowerCase()}`
                        : "Not yet"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-secondary mt-3 text-sm">No scheduled tasks yet.</p>
        )}
      </section>

      <section aria-labelledby="rules-overview" className="mt-10">
        <h2 className="font-display text-xl font-semibold" id="rules-overview">
          Workflow rules per project
        </h2>
        <ul className="mt-3 grid gap-1 text-sm">
          {projects.map((project) => (
            <li key={project.id}>
              <Link
                className="text-link underline underline-offset-2"
                href={`/app/projects/${project.id}/workflow`}
              >
                {project.name}
              </Link>
              <span className="text-secondary">
                {" "}
                · {ruleCount[project.id] ?? 0} active rule(s)
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
