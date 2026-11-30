import { describe, expect, it } from "vitest";

import {
  canTransition,
  transitionSummary,
  WORKFLOW_STATUSES,
  workflowActions,
} from "./content-workflow";

describe("content workflow", () => {
  it("offers at least one action for every status", () => {
    for (const status of WORKFLOW_STATUSES)
      expect(workflowActions(status).length).toBeGreaterThan(0);
  });

  it("approves drafts and never skips review", () => {
    expect(canTransition("DRAFT", "APPROVED")).toBe(true);
    expect(canTransition("IDEA", "APPROVED")).toBe(false);
    expect(canTransition("IDEA", "PUBLISHED")).toBe(false);
    expect(canTransition("PUBLISHED", "DRAFT")).toBe(true);
  });

  it("describes a transition for the activity history", () => {
    expect(transitionSummary("Home", "DRAFT", "APPROVED")).toBe(
      "“Home” approved.",
    );
    expect(transitionSummary("Home", "APPROVED", "DRAFT")).toBe(
      "“Home” sent back for changes.",
    );
  });
});
