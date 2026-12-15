import { z } from "zod";

import {
  REPURPOSE_TARGETS,
  type RepurposeTarget,
} from "@/domain/repurpose/repurpose";
import {
  WorkflowStatusSchema,
  type WorkflowStatus,
} from "@/domain/workflow/content-workflow";

// Automation: workflow rules react to production events; scheduled tasks run
// on a clock in the worker. Everything stays inside Web Content Flow: no
// external service is called except the WordPress site the owner connected.

export const CONTENT_MODULES = [
  "WEBSITE",
  "SOCIAL",
  "ADS",
  "VIDEO",
  "COPY",
  "CALENDAR",
] as const;
const ModuleSchema = z.enum(CONTENT_MODULES);

export const RULE_TRIGGERS = {
  STATUS_CHANGED: "Content moves to a status",
} as const;
export const RULE_ACTIONS = {
  NOTIFY: "Notify me",
  SET_DUE_DATE: "Set a due date",
  WORDPRESS_DRAFT: "Send to WordPress as a draft",
  REPURPOSE: "Repurpose into new content",
} as const;
export type RuleAction = keyof typeof RULE_ACTIONS;

const repurposeTargets = Object.keys(REPURPOSE_TARGETS) as [
  RepurposeTarget,
  ...RepurposeTarget[],
];

export const RuleConfigSchema = z
  .object({
    toStatus: WorkflowStatusSchema,
    message: z.string().trim().max(300).optional(),
    days: z.number().int().min(0).max(365).optional(),
    target: z.enum(repurposeTargets).optional(),
  })
  .strict();
export type RuleConfig = z.infer<typeof RuleConfigSchema>;

export const WorkflowRuleInputSchema = z
  .object({
    name: z.string().trim().min(2, "Name the rule.").max(120),
    trigger: z.literal("STATUS_CHANGED"),
    module: ModuleSchema.optional(),
    action: z.enum(Object.keys(RULE_ACTIONS) as [RuleAction, ...RuleAction[]]),
    config: RuleConfigSchema,
  })
  .superRefine((value, context) => {
    if (value.action === "SET_DUE_DATE" && value.config.days === undefined)
      context.addIssue({
        code: "custom",
        path: ["config", "days"],
        message: "Say how many days until the due date.",
      });
    if (value.action === "REPURPOSE" && !value.config.target)
      context.addIssue({
        code: "custom",
        path: ["config", "target"],
        message: "Choose what to create.",
      });
    if (value.action === "REPURPOSE" && value.module === "CALENDAR")
      context.addIssue({
        code: "custom",
        path: ["module"],
        message: "Calendars cannot be repurposed.",
      });
  });
export type WorkflowRuleInput = z.infer<typeof WorkflowRuleInputSchema>;

export type StatusEvent = {
  module: string;
  from: WorkflowStatus;
  to: WorkflowStatus;
};
type StoredRule = {
  trigger: string;
  module: string | null;
  enabled: boolean;
  config: unknown;
};

/** Enabled rules whose trigger matches a status change. */
export function matchingRules<T extends StoredRule>(
  rules: T[],
  event: StatusEvent,
): (T & { parsedConfig: RuleConfig })[] {
  const matched: (T & { parsedConfig: RuleConfig })[] = [];
  for (const rule of rules) {
    if (!rule.enabled || rule.trigger !== "STATUS_CHANGED") continue;
    if (rule.module && rule.module !== event.module) continue;
    const config = RuleConfigSchema.safeParse(rule.config);
    if (!config.success || config.data.toStatus !== event.to) continue;
    matched.push({ ...rule, parsedConfig: config.data });
  }
  return matched;
}

export function describeRule(rule: {
  module: string | null;
  action: string;
  config: unknown;
}) {
  const config = RuleConfigSchema.safeParse(rule.config);
  if (!config.success) return "Invalid rule";
  const what = rule.module ? rule.module.toLowerCase() : "any";
  const action = RULE_ACTIONS[rule.action as RuleAction] ?? rule.action;
  const detail =
    rule.action === "SET_DUE_DATE"
      ? ` in ${config.data.days} day(s)`
      : rule.action === "REPURPOSE" && config.data.target
        ? `: ${REPURPOSE_TARGETS[config.data.target].label.toLowerCase()}`
        : "";
  return `When ${what} content moves to ${config.data.toStatus.toLowerCase()} → ${action.toLowerCase()}${detail}`;
}

// Scheduled tasks ------------------------------------------------------------

export const TASK_FREQUENCIES = {
  ONCE: "Once",
  HOURLY: "Every hour",
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
} as const;
export type TaskFrequency = keyof typeof TASK_FREQUENCIES;

export const TASK_KINDS = {
  DUE_DIGEST: "Due-date digest",
  WORDPRESS_SYNC: "WordPress status sync",
  CONTENT_BATCH: "Content batch",
  AGENT_REVIEW: "Area agent",
} as const;
export type TaskKind = keyof typeof TASK_KINDS;

export const AGENT_AREAS = {
  SOCIAL: "Social media",
  COPY: "Copy and articles",
  SEO: "SEO",
  PRODUCTION: "Production board",
} as const;
export type AgentArea = keyof typeof AGENT_AREAS;

export const BATCH_TYPES = {
  SOCIAL_POST: { module: "SOCIAL", label: "Social posts" },
  NEWS_ARTICLE: { module: "COPY", label: "News articles" },
  MARKETING_EMAIL: { module: "COPY", label: "Marketing emails" },
  HEADLINE_SET: { module: "COPY", label: "Headline sets" },
} as const;
export type BatchType = keyof typeof BATCH_TYPES;

const SOCIAL_PLATFORMS = [
  "INSTAGRAM",
  "FACEBOOK",
  "LINKEDIN",
  "X",
  "TIKTOK",
  "YOUTUBE",
] as const;

export const TaskConfigSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("DUE_DIGEST"),
      days: z.number().int().min(0).max(60),
    })
    .strict(),
  z.object({ kind: z.literal("WORDPRESS_SYNC") }).strict(),
  z
    .object({
      kind: z.literal("CONTENT_BATCH"),
      type: z.enum(Object.keys(BATCH_TYPES) as [BatchType, ...BatchType[]]),
      platform: z.enum(SOCIAL_PLATFORMS).optional(),
      topics: z
        .array(z.string().trim().min(3).max(300))
        .min(1, "Add at least one topic, one per line.")
        .max(20, "Use up to 20 topics per batch."),
    })
    .strict(),
  z
    .object({
      kind: z.literal("AGENT_REVIEW"),
      area: z.enum(Object.keys(AGENT_AREAS) as [AgentArea, ...AgentArea[]]),
      maxProposals: z.number().int().min(1).max(5),
    })
    .strict(),
]);
export type TaskConfig = z.infer<typeof TaskConfigSchema>;

export const ScheduledTaskInputSchema = z.object({
  name: z.string().trim().min(2, "Name the task.").max(120),
  frequency: z.enum(
    Object.keys(TASK_FREQUENCIES) as [TaskFrequency, ...TaskFrequency[]],
  ),
  firstRunAt: z.coerce.date(),
  config: TaskConfigSchema,
  // Chaining: run this task right after another one finishes well.
  afterTaskId: z.string().trim().min(1).max(64).optional(),
});
export type ScheduledTaskInput = z.infer<typeof ScheduledTaskInputSchema>;

/** The next run after `from`, or null when a one-off task has run. Months
 * keep the day of the month where possible (31 Jan → 28/29 Feb). */
export function nextRunAt(frequency: TaskFrequency, from: Date): Date | null {
  const next = new Date(from);
  switch (frequency) {
    case "ONCE":
      return null;
    case "HOURLY":
      next.setUTCHours(next.getUTCHours() + 1);
      return next;
    case "DAILY":
      next.setUTCDate(next.getUTCDate() + 1);
      return next;
    case "WEEKLY":
      next.setUTCDate(next.getUTCDate() + 7);
      return next;
    case "MONTHLY": {
      const day = next.getUTCDate();
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + 1);
      const last = new Date(
        Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0),
      ).getUTCDate();
      next.setUTCDate(Math.min(day, last));
      return next;
    }
  }
}

/** Skips missed runs (the computer was off): the next run is the first slot
 * after now, not a burst of catch-up runs. */
export function nextRunAfter(
  frequency: TaskFrequency,
  scheduled: Date,
  now: Date,
): Date | null {
  let next = nextRunAt(frequency, scheduled);
  let guard = 0;
  while (next && next <= now && guard < 10_000) {
    next = nextRunAt(frequency, next);
    guard += 1;
  }
  return next;
}

// Recommendations -----------------------------------------------------------

export type RecommendationInput = {
  projectId: string;
  projectName: string;
  hasBrandProfile: boolean;
  knowledgeDocuments: number;
  items: {
    id: string;
    module: string;
    title: string;
    status: string;
    dueDate: Date | null;
    updatedAt: Date;
  }[];
  imagesWithoutAlt: number;
  seoScore: number | null;
  rules: number;
  tasks: number;
  wordpressConnected: boolean;
};
export type Recommendation = {
  id: string;
  priority: "high" | "medium" | "low";
  title: string;
  detail: string;
  href: string;
};

const DAY = 86_400_000;

/** Deterministic next-best actions from the project's own state. */
export function recommendations(
  input: RecommendationInput,
  now = new Date(),
): Recommendation[] {
  const base = `/app/projects/${input.projectId}`;
  const out: Recommendation[] = [];
  const open = input.items.filter((item) => item.status !== "PUBLISHED");
  if (!input.hasBrandProfile)
    out.push({
      id: "brand-profile",
      priority: "high",
      title: "Generate the Brand Profile",
      detail:
        "Every module writes from it. Nothing can be generated without it.",
      href: `${base}/brand-profile`,
    });
  const overdue = open.filter(
    (item) => item.dueDate && item.dueDate.getTime() < now.getTime(),
  );
  if (overdue.length)
    out.push({
      id: "overdue",
      priority: "high",
      title: `${overdue.length} item(s) past their due date`,
      detail: overdue
        .slice(0, 3)
        .map((item) => item.title)
        .join(" · "),
      href: `${base}/board`,
    });
  const stale = input.items.filter(
    (item) =>
      item.status === "DRAFT" &&
      now.getTime() - item.updatedAt.getTime() > 7 * DAY,
  );
  if (stale.length)
    out.push({
      id: "stale-review",
      priority: "medium",
      title: `${stale.length} item(s) waiting for review for over a week`,
      detail:
        "Approve them or send them back to ideas to keep the board moving.",
      href: `${base}/board`,
    });
  const approved = input.items.filter((item) => item.status === "APPROVED");
  if (approved.length >= 3)
    out.push({
      id: "approved-backlog",
      priority: "medium",
      title: `${approved.length} approved item(s) are not scheduled`,
      detail: input.wordpressConnected
        ? "Schedule them on WordPress or plan them in the Calendar."
        : "Plan them in the Calendar.",
      href: `${base}/board`,
    });
  const recent = input.items.filter(
    (item) =>
      item.module === "SOCIAL" &&
      now.getTime() - item.updatedAt.getTime() < 14 * DAY,
  );
  if (input.hasBrandProfile && recent.length === 0)
    out.push({
      id: "social-gap",
      priority: "low",
      title: "No social content in the last two weeks",
      detail: "Repurpose a recent article or add a content batch task.",
      href: `${base}/content/social`,
    });
  if (input.imagesWithoutAlt)
    out.push({
      id: "alt-text",
      priority: "medium",
      title: `${input.imagesWithoutAlt} image(s) without ALT text`,
      detail: "Screen readers and search engines need a short description.",
      href: `${base}/assets`,
    });
  if (input.seoScore !== null && input.seoScore < 70)
    out.push({
      id: "seo",
      priority: "medium",
      title: `SEO score is ${input.seoScore}/100`,
      detail: "Open SEO Studio for the checks that fail.",
      href: `${base}/seo`,
    });
  if (input.knowledgeDocuments === 0 && input.hasBrandProfile)
    out.push({
      id: "knowledge",
      priority: "low",
      title: "Add the client's documents",
      detail: input.wordpressConnected
        ? "Import the existing site from WordPress or add catalogues and FAQs."
        : "Catalogues, price lists and FAQs make generated facts accurate.",
      href: `${base}/knowledge`,
    });
  if (input.rules === 0 && input.items.length >= 5)
    out.push({
      id: "rules",
      priority: "low",
      title: "Automate a repeated step",
      detail: "For example: notify me when content is approved.",
      href: `${base}/workflow`,
    });
  const order = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => order[a.priority] - order[b.priority]);
}
