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
  blockers = [],
}: {
  itemId: string;
  status: WorkflowStatus;
  /** Fase 07: why this item cannot be approved yet (also enforced on the server). */
  blockers?: readonly string[];
  /** Id of the element naming the item, when several items share a page. */
  describedBy?: string | undefined;
}) {
  const blocked = blockers.length > 0;
  const blockerId = `approval-blockers-${itemId}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {workflowActions(status).map((action) =>
        action.to === "APPROVED" && blocked ? (
          <button
            aria-describedby={blockerId}
            className="border-default bg-surface-subtle text-secondary rounded-control min-h-9 cursor-not-allowed border px-3 text-xs font-semibold"
            disabled
            key={action.to}
            type="button"
          >
            {action.label}
          </button>
        ) : (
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
        ),
      )}
      {blocked && workflowActions(status).some((a) => a.to === "APPROVED") ? (
        <p className="text-secondary w-full text-xs" id={blockerId} role="note">
          {blockers.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
