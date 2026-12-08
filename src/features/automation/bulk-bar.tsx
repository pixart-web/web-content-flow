"use client";

import { useActionState, useState } from "react";

import {
  fieldClass,
  primaryButtonClass,
  type FormState,
} from "@/components/shared/action-form";
import {
  WORKFLOW_LABELS,
  WORKFLOW_STATUSES,
} from "@/domain/workflow/content-workflow";

/** Acts on the board items whose checkbox points at this form (form="bulk-form"). */
export function BulkBar({
  action,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [operation, setOperation] = useState("status");
  return (
    <form
      action={formAction}
      aria-label="Bulk actions for selected items"
      className="border-default bg-surface rounded-card mt-6 flex flex-wrap items-end gap-3 border p-3"
      id="bulk-form"
    >
      <div>
        <label className="text-sm font-semibold" htmlFor="bulk-operation">
          Selected items
        </label>
        <select
          className={`${fieldClass} mt-1`}
          id="bulk-operation"
          name="operation"
          onChange={(event) => setOperation(event.target.value)}
          value={operation}
        >
          <option value="status">Move to</option>
          <option value="due">Set due date</option>
          <option value="assign">Assign to</option>
        </select>
      </div>
      {operation === "status" ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="bulk-status">
            Status
          </label>
          <select
            className={`${fieldClass} mt-1`}
            id="bulk-status"
            name="status"
          >
            {WORKFLOW_STATUSES.map((status) => (
              <option key={status} value={status}>
                {WORKFLOW_LABELS[status]}
              </option>
            ))}
          </select>
        </div>
      ) : operation === "due" ? (
        <div>
          <label className="text-sm font-semibold" htmlFor="bulk-due">
            Due date (empty clears it)
          </label>
          <input
            className={`${fieldClass} mt-1`}
            id="bulk-due"
            name="dueDate"
            type="date"
          />
        </div>
      ) : (
        <div>
          <label className="text-sm font-semibold" htmlFor="bulk-assignee">
            Person (empty clears it)
          </label>
          <input
            className={`${fieldClass} mt-1`}
            id="bulk-assignee"
            maxLength={120}
            name="assignee"
          />
        </div>
      )}
      <button className={primaryButtonClass} disabled={pending}>
        {pending ? "Applying…" : "Apply"}
      </button>
      <p
        aria-live="polite"
        className={`text-sm ${state?.ok ? "text-success" : "text-error"}`}
      >
        {state?.message ?? ""}
      </p>
    </form>
  );
}
