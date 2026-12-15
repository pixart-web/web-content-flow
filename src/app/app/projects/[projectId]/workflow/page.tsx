import {
  describeRule,
  TASK_FREQUENCIES,
  TASK_KINDS,
  type TaskFrequency,
  type TaskKind,
} from "@/domain/automation/automation";
import {
  changeRuleAction,
  changeTaskAction,
  saveRuleAction,
  saveTaskAction,
} from "@/features/automation/automation-actions";
import { RuleForm, TaskForm } from "@/features/automation/automation-forms";
import { requireProjectOwner } from "@/server/auth/authorization";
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

// Automation for one project: rules that react to the production board and
// tasks the worker runs on a schedule.
export default async function ProjectWorkflowPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { userId } = await requireProjectOwner(projectId);
  const prisma = getPrisma();
  const [rules, tasks, wordpress, recent] = await Promise.all([
    prisma.workflowRule.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    }),
    prisma.scheduledTask.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
    }),
    getWordPressSettings(prisma, userId),
    prisma.activityEvent.findMany({
      where: {
        projectId,
        kind: { in: ["automation.rule", "automation.task"] },
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);
  const taskNames = Object.fromEntries(
    tasks.map((task) => [task.id, task.name]),
  );
  return (
    <div className="grid gap-6">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section
          aria-labelledby="rules-heading"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-display text-xl font-semibold" id="rules-heading">
            Workflow rules
          </h2>
          <p className="text-secondary mt-2 text-sm">
            Rules react when content moves on the production board. They never
            approve or publish anything on their own.
          </p>
          {rules.length ? (
            <ul className="mt-4 grid gap-2">
              {rules.map((rule) => (
                <li
                  className="border-default rounded-control flex flex-wrap items-start justify-between gap-3 border p-3"
                  key={rule.id}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {rule.name}
                      {rule.enabled ? "" : " · paused"}
                    </p>
                    <p className="text-secondary text-xs">
                      {describeRule(rule)}
                    </p>
                  </div>
                  <div className="flex gap-3 text-sm">
                    <form
                      action={changeRuleAction.bind(null, {
                        projectId,
                        ruleId: rule.id,
                        enabled: !rule.enabled,
                      })}
                    >
                      <button className="text-link min-h-11 font-semibold underline underline-offset-2">
                        {rule.enabled ? "Pause" : "Resume"}
                      </button>
                    </form>
                    <form
                      action={changeRuleAction.bind(null, {
                        projectId,
                        ruleId: rule.id,
                        remove: true,
                      })}
                    >
                      <button className="text-error min-h-11 font-semibold underline underline-offset-2">
                        Delete
                      </button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-secondary mt-4 text-sm">No rules yet.</p>
          )}
        </section>
        <section
          aria-labelledby="new-rule"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-semibold" id="new-rule">
            New rule
          </h2>
          <div className="mt-4">
            <RuleForm
              action={saveRuleAction.bind(null, projectId)}
              wordpressConnected={wordpress.configured}
            />
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section
          aria-labelledby="tasks-heading"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-display text-xl font-semibold" id="tasks-heading">
            Scheduled tasks
          </h2>
          <p className="text-secondary mt-2 text-sm">
            Run by the background worker on this computer, while the app is
            open. Missed runs are skipped, not repeated. Content created by a
            task or an agent arrives on the board for approval.
          </p>
          {tasks.length ? (
            <ul className="mt-4 grid gap-2">
              {tasks.map((task) => {
                const after = (task.config as { afterTaskId?: string } | null)
                  ?.afterTaskId;
                return (
                  <li
                    className="border-default rounded-control flex flex-wrap items-start justify-between gap-3 border p-3"
                    key={task.id}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        {task.name}
                        {task.enabled ? "" : " · paused"}
                      </p>
                      <p className="text-secondary text-xs">
                        {TASK_KINDS[task.kind as TaskKind] ?? task.kind} ·{" "}
                        {after
                          ? `after “${taskNames[after] ?? "a deleted task"}”`
                          : TASK_FREQUENCIES[task.frequency as TaskFrequency]}
                        {task.enabled &&
                        task.nextRunAt.getTime() !== WAITING.getTime()
                          ? ` · next ${when.format(task.nextRunAt)} UTC`
                          : ""}
                      </p>
                      {task.lastRunAt ? (
                        <p
                          className={`text-xs ${task.lastStatus === "FAILED" ? "text-error" : "text-secondary"}`}
                        >
                          Last run {when.format(task.lastRunAt)} UTC:{" "}
                          {task.lastStatus?.toLowerCase()}
                          {task.lastResult ? ` — ${task.lastResult}` : ""}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex gap-3 text-sm">
                      <form
                        action={changeTaskAction.bind(null, {
                          projectId,
                          taskId: task.id,
                          run: true,
                        })}
                      >
                        <button className="text-link min-h-11 font-semibold underline underline-offset-2">
                          Run now
                        </button>
                      </form>
                      <form
                        action={changeTaskAction.bind(null, {
                          projectId,
                          taskId: task.id,
                          enabled: !task.enabled,
                        })}
                      >
                        <button className="text-link min-h-11 font-semibold underline underline-offset-2">
                          {task.enabled ? "Pause" : "Resume"}
                        </button>
                      </form>
                      <form
                        action={changeTaskAction.bind(null, {
                          projectId,
                          taskId: task.id,
                          remove: true,
                        })}
                      >
                        <button className="text-error min-h-11 font-semibold underline underline-offset-2">
                          Delete
                        </button>
                      </form>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-secondary mt-4 text-sm">
              No scheduled tasks yet.
            </p>
          )}
        </section>
        <section
          aria-labelledby="new-task"
          className="border-default bg-surface rounded-panel border p-6"
        >
          <h2 className="font-semibold" id="new-task">
            New task
          </h2>
          <div className="mt-4">
            <TaskForm
              action={saveTaskAction.bind(null, projectId)}
              tasks={tasks.map((task) => ({ id: task.id, name: task.name }))}
              wordpressConnected={wordpress.configured}
            />
          </div>
        </section>
      </div>

      <section
        aria-labelledby="automation-history"
        className="border-default bg-surface rounded-panel border p-6"
      >
        <h2 className="font-semibold" id="automation-history">
          Recent runs
        </h2>
        {recent.length ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {recent.map((event) => (
              <li key={event.id}>
                <span className="text-secondary">
                  {when.format(event.createdAt)} UTC ·{" "}
                </span>
                {event.summary}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary mt-3 text-sm">Nothing has run yet.</p>
        )}
      </section>
    </div>
  );
}
