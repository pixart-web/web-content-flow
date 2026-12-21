import { z } from "zod";

// Fase 07 (Business & Marketing Strategy): one plan per business objective.
// A draft may be incomplete; approval is blocked until the plan names who
// it is for and how success is measured (doc 61: "bloquear a aprovação se
// faltar público ou indicador").

export const strategyObjectives = [
  "AWARENESS",
  "LEADS",
  "SALES",
  "RETENTION",
  "LAUNCH",
] as const;
export type StrategyObjective = (typeof strategyObjectives)[number];

export const OBJECTIVE_LABELS: Record<StrategyObjective, string> = {
  AWARENESS: "Grow awareness",
  LEADS: "Generate leads",
  SALES: "Increase sales",
  RETENTION: "Keep customers",
  LAUNCH: "Launch something new",
};

const Line = z.string().trim().min(1).max(300);

export const StrategyIndicatorSchema = z
  .object({
    metric: Line,
    target: z.string().trim().max(120),
    measurement: z.string().trim().max(300),
  })
  .strict();

export const StrategyPlanSnapshotSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    contentType: z.literal("STRATEGY_PLAN"),
    title: z.string().trim().min(2).max(160),
    objective: z.enum(strategyObjectives),
    // Drafts may leave these empty; approvalBlockers says what is missing.
    audience: z
      .object({
        summary: z.string().trim().max(1000),
        segments: z.array(Line).max(10),
      })
      .strict(),
    indicators: z.array(StrategyIndicatorSchema).max(10),
    initiatives: z.array(Line).max(15),
    timeline: z.string().trim().max(300),
    risks: z.array(Line).max(10),
  })
  .strict();
export type StrategyPlanSnapshot = z.infer<typeof StrategyPlanSnapshotSchema>;

export function approvalBlockers(
  module: string,
  type: string,
  snapshot: unknown,
): string[] {
  if (module === "COPY" && type === "STRATEGY_PLAN") {
    const plan = StrategyPlanSnapshotSchema.safeParse(snapshot);
    if (!plan.success)
      return ["The plan is not valid. Open it and save it again."];
    const blockers: string[] = [];
    if (
      plan.data.audience.summary.length < 2 &&
      plan.data.audience.segments.length === 0
    )
      blockers.push("Add the target audience before approving.");
    if (plan.data.indicators.length === 0)
      blockers.push("Add at least one indicator before approving.");
    return blockers;
  }
  if (module === "ADS" && type === "CAMPAIGN_PLAN") {
    const plan = snapshot as {
      audiences?: unknown[];
      kpis?: unknown[];
    } | null;
    const blockers: string[] = [];
    if (!plan?.audiences?.length)
      blockers.push("Add the target audience before approving.");
    if (!plan?.kpis?.length)
      blockers.push("Add at least one indicator before approving.");
    return blockers;
  }
  return [];
}

// A first draft from the Brand Profile: what the brand already says about
// its audience, plus initiatives per objective. Indicators start empty on
// purpose: the owner chooses what to measure.
const initiativesByObjective: Record<StrategyObjective, string[]> = {
  AWARENESS: [
    "Publish one useful article a week on the website",
    "Post three times a week on the main social network",
    "Run a small reach campaign around the key message",
  ],
  LEADS: [
    "Offer a guide or checklist in exchange for an email",
    "Add a clear contact form to every service page",
    "Follow up new contacts within one working day",
  ],
  SALES: [
    "Highlight the best-selling offer on the home page",
    "Run a time-limited offer for existing contacts",
    "Retarget visitors who viewed a product",
  ],
  RETENTION: [
    "Send a monthly newsletter with practical tips",
    "Ask for feedback after each purchase",
    "Reward repeat customers",
  ],
  LAUNCH: [
    "Announce the launch date two weeks ahead",
    "Prepare a launch page and a short video",
    "Brief partners and existing customers first",
  ],
};

export function draftStrategyPlan(input: {
  objective: StrategyObjective;
  brandName: string;
  audienceSummary?: string | null;
}): StrategyPlanSnapshot {
  return StrategyPlanSnapshotSchema.parse({
    schemaVersion: "1.0",
    contentType: "STRATEGY_PLAN",
    title: `${input.brandName}: ${OBJECTIVE_LABELS[input.objective]}`.slice(
      0,
      160,
    ),
    objective: input.objective,
    audience: {
      summary: (input.audienceSummary ?? "").slice(0, 1000),
      segments: [],
    },
    indicators: [],
    initiatives: initiativesByObjective[input.objective],
    timeline: "Next 3 months",
    risks: [],
  });
}

// "metric | target | how it is measured", one per line.
export function parseIndicatorLines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((line) => {
      const [metric = "", target = "", measurement = ""] = line
        .split("|")
        .map((part) => part.trim());
      return { metric, target, measurement };
    })
    .filter((indicator) => indicator.metric.length > 0);
}

export const formatIndicatorLines = (
  indicators: StrategyPlanSnapshot["indicators"],
) =>
  indicators
    .map((indicator) =>
      [indicator.metric, indicator.target, indicator.measurement].join(" | "),
    )
    .join("\n");

export const parseLines = (text: string, max: number) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, max);
