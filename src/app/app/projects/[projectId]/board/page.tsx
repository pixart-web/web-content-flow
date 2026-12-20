import Link from "next/link";
import { approvalBlockers } from "@/domain/strategy/strategy-plan";

import {
  WORKFLOW_HINTS,
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
} from "@/domain/workflow/content-workflow";
import { bulkBoardAction } from "@/features/automation/automation-actions";
import { BulkBar } from "@/features/automation/bulk-bar";
import { WorkflowButtons } from "@/features/workflow/workflow-buttons";
import { STUDIO_MODULES } from "@/features/studio/studio-modules";
import { requireProjectOwner } from "@/server/auth/authorization";
import { getPrisma } from "@/server/db/prisma";

const MODULE_LABEL = Object.fromEntries(
  STUDIO_MODULES.map((entry) => [entry.module, entry.label]),
);

// Production board: every content item of the project by workflow status.
// The AI produces, a person approves: nothing is approved or published
// without a click here.
export default async function ProjectBoardPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const { project } = await requireProjectOwner(projectId);
  const items = await getPrisma().contentItem.findMany({
    where: { projectId, type: { not: "FOUNDATION_COPY" } },
    select: {
      id: true,
      title: true,
      module: true,
      type: true,
      status: true,
      updatedAt: true,
      dueDate: true,
      assignee: true,
      currentVersion: { select: { snapshot: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  const formatter = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
  });
  const now = new Date();
  return (
    <div>
      <header className="max-w-3xl">
        <p className="text-secondary text-sm">{project.name}</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">
          Production board
        </h1>
        <p className="text-secondary mt-3 max-w-prose">
          The AI produces, you approve. Move each piece from review to approved,
          scheduled and published. Every change is kept in the activity history.
        </p>
      </header>
      {items.length === 0 ? (
        <p className="border-default bg-surface-subtle rounded-card mt-8 border p-5 text-sm">
          No content yet. Generate content in any module and it appears here for
          review.
        </p>
      ) : (
        <>
          <BulkBar action={bulkBoardAction.bind(null, projectId)} />
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
            {WORKFLOW_STATUSES.map((status) => {
              const column = items.filter((item) => item.status === status);
              return (
                <section
                  aria-labelledby={`column-${status}`}
                  className="bg-surface-subtle rounded-card min-w-0 p-3"
                  key={status}
                >
                  <h2
                    className="flex items-baseline justify-between gap-2 px-1 font-semibold"
                    id={`column-${status}`}
                  >
                    {WORKFLOW_LABELS[status]}
                    <span className="text-secondary text-sm font-normal">
                      {column.length}
                    </span>
                  </h2>
                  <p className="text-secondary px-1 text-xs">
                    {WORKFLOW_HINTS[status]}
                  </p>
                  <ul className="mt-3 space-y-3">
                    {column.map((item) => (
                      <li
                        className="border-default bg-surface rounded-card border p-3"
                        key={item.id}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            aria-label={`Select ${item.title}`}
                            className="mt-0.5 size-4"
                            form="bulk-form"
                            name="itemIds"
                            type="checkbox"
                            value={item.id}
                          />
                          <p className="text-secondary text-xs">
                            {MODULE_LABEL[item.module] ?? item.module} ·{" "}
                            {formatter.format(item.updatedAt)}
                          </p>
                        </div>
                        <Link
                          className="mt-1 block font-semibold break-words hover:underline"
                          id={`board-item-${item.id}`}
                          href={
                            item.type === "STRATEGY_PLAN"
                              ? `/app/projects/${projectId}/strategy/${item.id}`
                              : `/app/projects/${projectId}/content/${item.module.toLocaleLowerCase()}/${item.id}`
                          }
                        >
                          {item.title}
                        </Link>
                        {item.dueDate || item.assignee ? (
                          <p className="mt-1 text-xs">
                            {item.dueDate ? (
                              <span
                                className={
                                  item.dueDate < now && status !== "PUBLISHED"
                                    ? "text-error font-semibold"
                                    : "text-secondary"
                                }
                              >
                                Due {formatter.format(item.dueDate)}
                                {item.dueDate < now && status !== "PUBLISHED"
                                  ? " (overdue)"
                                  : ""}
                              </span>
                            ) : null}
                            {item.dueDate && item.assignee ? (
                              <span className="text-secondary"> · </span>
                            ) : null}
                            {item.assignee ? (
                              <span className="text-secondary">
                                {item.assignee}
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        <div className="mt-3">
                          <WorkflowButtons
                            blockers={approvalBlockers(
                              item.module,
                              item.type,
                              item.currentVersion?.snapshot ?? null,
                            )}
                            describedBy={`board-item-${item.id}`}
                            itemId={item.id}
                            status={item.status}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
