import {
  type WorkflowStatus,
  workflowActions,
} from "@/domain/workflow/content-workflow";

import { changeContentStatusAction } from "./workflow-actions";

/** Buttons that move an item to the next workflow steps (server action). */
export function WorkflowButtons({
  itemId,
  status,
  describedBy,
}: {
  itemId: string;
  status: WorkflowStatus;
  /** Id of the element naming the item, when several items share a page. */
  describedBy?: string | undefined;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {workflowActions(status).map((action) => (
        <form action={changeContentStatusAction} key={action.to}>
          <input name="itemId" type="hidden" value={itemId} />
          <input name="from" type="hidden" value={status} />
          <input name="to" type="hidden" value={action.to} />
          <button
            aria-describedby={describedBy}
            className={
              action.primary
                ? "bg-action-primary text-inverse hover:bg-action-primary-hover rounded-control min-h-9 px-3 text-xs font-semibold"
                : "border-strong bg-surface hover:bg-surface-subtle rounded-control min-h-9 border px-3 text-xs font-semibold"
            }
          >
            {action.label}
          </button>
        </form>
      ))}
    </div>
  );
}
