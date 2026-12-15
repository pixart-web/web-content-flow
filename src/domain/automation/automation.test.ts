import { describe, expect, it } from "vitest";

import {
  describeRule,
  matchingRules,
  nextRunAfter,
  nextRunAt,
  recommendations,
  ScheduledTaskInputSchema,
  WorkflowRuleInputSchema,
} from "./automation";

describe("workflow rules", () => {
  const rules = [
    {
      id: "a",
      trigger: "STATUS_CHANGED",
      module: null,
      enabled: true,
      action: "NOTIFY",
      config: { toStatus: "APPROVED" },
    },
    {
      id: "b",
      trigger: "STATUS_CHANGED",
      module: "SOCIAL",
      enabled: true,
      action: "NOTIFY",
      config: { toStatus: "APPROVED" },
    },
    {
      id: "c",
      trigger: "STATUS_CHANGED",
      module: null,
      enabled: false,
      action: "NOTIFY",
      config: { toStatus: "APPROVED" },
    },
    {
      id: "d",
      trigger: "STATUS_CHANGED",
      module: null,
      enabled: true,
      action: "NOTIFY",
      config: { toStatus: "PUBLISHED" },
    },
    {
      id: "e",
      trigger: "STATUS_CHANGED",
      module: null,
      enabled: true,
      action: "NOTIFY",
      config: { broken: true },
    },
  ];

  it("matches enabled rules by status and module", () => {
    expect(
      matchingRules(rules, {
        module: "COPY",
        from: "DRAFT",
        to: "APPROVED",
      }).map((r) => r.id),
    ).toEqual(["a"]);
    expect(
      matchingRules(rules, {
        module: "SOCIAL",
        from: "DRAFT",
        to: "APPROVED",
      }).map((r) => r.id),
    ).toEqual(["a", "b"]);
  });

  it("validates action-specific settings", () => {
    expect(
      WorkflowRuleInputSchema.safeParse({
        name: "Due",
        trigger: "STATUS_CHANGED",
        action: "SET_DUE_DATE",
        config: { toStatus: "APPROVED" },
      }).success,
    ).toBe(false);
    expect(
      WorkflowRuleInputSchema.safeParse({
        name: "Repurpose",
        trigger: "STATUS_CHANGED",
        action: "REPURPOSE",
        config: { toStatus: "PUBLISHED", target: "SOCIAL_POSTS" },
      }).success,
    ).toBe(true);
    expect(
      describeRule({
        module: "COPY",
        action: "SET_DUE_DATE",
        config: { toStatus: "APPROVED", days: 3 },
      }),
    ).toBe("When copy content moves to approved → set a due date in 3 day(s)");
  });
});

describe("schedules", () => {
  it("computes the next run per frequency", () => {
    const from = new Date("2027-01-31T09:00:00Z");
    expect(nextRunAt("ONCE", from)).toBeNull();
    expect(nextRunAt("HOURLY", from)?.toISOString()).toBe(
      "2027-01-31T10:00:00.000Z",
    );
    expect(nextRunAt("DAILY", from)?.toISOString()).toBe(
      "2027-02-01T09:00:00.000Z",
    );
    expect(nextRunAt("WEEKLY", from)?.toISOString()).toBe(
      "2027-02-07T09:00:00.000Z",
    );
    expect(nextRunAt("MONTHLY", from)?.toISOString()).toBe(
      "2027-02-28T09:00:00.000Z",
    );
  });

  it("skips missed runs instead of catching up", () => {
    const next = nextRunAfter(
      "DAILY",
      new Date("2027-01-01T09:00:00Z"),
      new Date("2027-01-10T12:00:00Z"),
    );
    expect(next?.toISOString()).toBe("2027-01-11T09:00:00.000Z");
  });

  it("validates task settings", () => {
    expect(
      ScheduledTaskInputSchema.safeParse({
        name: "Batch",
        frequency: "WEEKLY",
        firstRunAt: "2027-01-01T09:00:00Z",
        config: { kind: "CONTENT_BATCH", type: "SOCIAL_POST", topics: [] },
      }).success,
    ).toBe(false);
  });
});

describe("recommendations", () => {
  it("puts urgent work first", () => {
    const now = new Date("2027-03-01T00:00:00Z");
    const list = recommendations(
      {
        projectId: "p",
        projectName: "P",
        hasBrandProfile: true,
        knowledgeDocuments: 0,
        items: [
          {
            id: "1",
            module: "COPY",
            title: "Late",
            status: "DRAFT",
            dueDate: new Date("2027-02-20"),
            updatedAt: new Date("2027-02-01"),
          },
        ],
        imagesWithoutAlt: 2,
        seoScore: 50,
        rules: 0,
        tasks: 0,
        wordpressConnected: false,
      },
      now,
    );
    expect(list[0]?.id).toBe("overdue");
    expect(list.map((r) => r.id)).toEqual(
      expect.arrayContaining([
        "stale-review",
        "alt-text",
        "seo",
        "social-gap",
        "knowledge",
      ]),
    );
  });
});
