import { z } from "zod";

// Production workflow: the AI produces, a person approves. Content moves
// forward one step at a time and can always go back for rework.
export const WORKFLOW_STATUSES = [
  "IDEA",
  "DRAFT",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
] as const;
export type WorkflowStatus = (typeof WORKFLOW_STATUSES)[number];
export const WorkflowStatusSchema = z.enum(WORKFLOW_STATUSES);

export const WORKFLOW_LABELS: Record<WorkflowStatus, string> = {
  IDEA: "Ideas",
  DRAFT: "In review",
  APPROVED: "Approved",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
};

export const WORKFLOW_HINTS: Record<WorkflowStatus, string> = {
  IDEA: "Not written yet",
  DRAFT: "Waiting for approval",
  APPROVED: "Ready to schedule",
  SCHEDULED: "Planned for publishing",
  PUBLISHED: "Live",
};

/** The actions offered for an item in a given status. */
export function workflowActions(
  status: WorkflowStatus,
): { to: WorkflowStatus; label: string; primary: boolean }[] {
  switch (status) {
    case "IDEA":
      return [{ to: "DRAFT", label: "Send to review", primary: true }];
    case "DRAFT":
      return [
        { to: "APPROVED", label: "Approve", primary: true },
        { to: "IDEA", label: "Back to ideas", primary: false },
      ];
    case "APPROVED":
      return [
        { to: "SCHEDULED", label: "Mark scheduled", primary: true },
        { to: "PUBLISHED", label: "Mark published", primary: false },
        { to: "DRAFT", label: "Request changes", primary: false },
      ];
    case "SCHEDULED":
      return [
        { to: "PUBLISHED", label: "Mark published", primary: true },
        { to: "APPROVED", label: "Unschedule", primary: false },
      ];
    case "PUBLISHED":
      return [{ to: "DRAFT", label: "Reopen for changes", primary: false }];
  }
}

export function canTransition(from: WorkflowStatus, to: WorkflowStatus) {
  return workflowActions(from).some((action) => action.to === to);
}

export function transitionSummary(
  title: string,
  from: WorkflowStatus,
  to: WorkflowStatus,
): string {
  const verb: Partial<Record<WorkflowStatus, string>> = {
    APPROVED: from === "DRAFT" ? "approved" : "moved back to approved",
    PUBLISHED: "marked as published",
    SCHEDULED: "marked as scheduled",
    DRAFT:
      from === "IDEA"
        ? "sent to review"
        : from === "PUBLISHED"
          ? "reopened for changes"
          : "sent back for changes",
    IDEA: "moved back to ideas",
  };
  return `“${title}” ${verb[to] ?? `moved to ${WORKFLOW_LABELS[to]}`}.`;
}
