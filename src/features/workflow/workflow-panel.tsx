import {
  WORKFLOW_HINTS,
  WORKFLOW_LABELS,
  type WorkflowStatus,
} from "@/domain/workflow/content-workflow";

import { WorkflowButtons } from "./workflow-buttons";

/** Approval strip on a content page: where the item is and what comes next. */
export function WorkflowPanel({
  item,
}: {
  item: { id: string; title: string; status: WorkflowStatus };
}) {
  return (
    <section
      aria-label="Approval"
      className="border-default bg-surface rounded-card flex flex-wrap items-center justify-between gap-3 border p-4"
    >
      <div>
        <p className="text-secondary text-xs font-semibold tracking-wide uppercase">
          Workflow
        </p>
        <p className="font-semibold">
          {WORKFLOW_LABELS[item.status]}{" "}
          <span className="text-secondary text-sm font-normal">
            · {WORKFLOW_HINTS[item.status]}
          </span>
        </p>
      </div>
      <WorkflowButtons
        itemId={item.id}
        status={item.status}
        title={item.title}
      />
    </section>
  );
}
