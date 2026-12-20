import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PrismaClient } from "../../src/generated/prisma/client";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/automation/rule-engine", () => ({
  runStatusRules: async () => [],
}));

import { changeContentStatus } from "../../src/server/services/content-workflow-service";
import {
  createStrategyPlan,
  getStrategyPlan,
  saveStrategyPlan,
} from "../../src/server/strategy/strategy-plan-service";

// Fase 07 (doc 61): a plan per objective; approval is blocked while the
// audience or the indicators are missing.

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl }),
});

const OWNER = "sp-owner";
const PROJECT = "sp-project";

beforeAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.user.create({
    data: { id: OWNER, email: "sp-owner@example.test" },
  });
  await prisma.project.create({
    data: {
      id: PROJECT,
      userId: OWNER,
      name: "Strategy test",
      brandName: "Forno Azul",
      type: "Business",
      status: "ACTIVE",
    },
  });
  const profile = await prisma.brandProfile.create({
    data: { projectId: PROJECT },
  });
  const version = await prisma.brandProfileVersion.create({
    data: {
      brandProfileId: profile.id,
      versionNumber: 1,
      schemaVersion: "1.0",
      snapshot: {},
      source: "MANUAL_EDIT",
      provenance: {},
    },
  });
  await prisma.project.update({
    where: { id: PROJECT },
    data: { currentBrandProfileVersionId: version.id },
  });
});
afterAll(async () => {
  await prisma.project.deleteMany({ where: { userId: OWNER } });
  await prisma.user.deleteMany({ where: { id: OWNER } });
  await prisma.$disconnect();
});

async function newPlan() {
  const created = await createStrategyPlan(prisma, {
    userId: OWNER,
    projectId: PROJECT,
    objective: "LEADS",
  });
  if (!created.ok) throw new Error(created.error.message);
  const found = await getStrategyPlan(prisma, {
    userId: OWNER,
    projectId: PROJECT,
    itemId: created.value.itemId,
  });
  return found!;
}

async function edit(
  plan: Awaited<ReturnType<typeof newPlan>>,
  change: Partial<typeof plan.plan>,
) {
  const result = await saveStrategyPlan(prisma, {
    userId: OWNER,
    projectId: PROJECT,
    itemId: plan.item.id,
    expectedCurrentVersionId: plan.item.currentVersionId!,
    snapshot: { ...plan.plan, ...change },
  });
  if (!result.ok) throw new Error(result.error.message);
  return (await getStrategyPlan(prisma, {
    userId: OWNER,
    projectId: PROJECT,
    itemId: plan.item.id,
  }))!;
}

const approve = (itemId: string) =>
  changeContentStatus(prisma, {
    userId: OWNER,
    itemId,
    expectedStatus: "DRAFT",
    status: "APPROVED",
  });

describe("strategy plans (fase 07)", () => {
  it("starts a draft per objective with initiatives but no indicators", async () => {
    const { plan, item } = await newPlan();
    expect(item.status).toBe("DRAFT");
    expect(plan.objective).toBe("LEADS");
    expect(plan.initiatives.length).toBeGreaterThan(0);
    expect(plan.indicators).toEqual([]);
  });

  it("blocks approval without audience or indicator, and allows it once both exist", async () => {
    let plan = await newPlan();
    const missingBoth = await approve(plan.item.id);
    expect(missingBoth).toMatchObject({
      ok: false,
      error: { code: "BLOCKED" },
    });
    if (!missingBoth.ok) {
      expect(missingBoth.error.message).toContain("target audience");
      expect(missingBoth.error.message).toContain("indicator");
    }

    plan = await edit(plan, {
      audience: { summary: "Cafés and small hotels in Porto", segments: [] },
    });
    const missingIndicator = await approve(plan.item.id);
    expect(missingIndicator.ok).toBe(false);
    if (!missingIndicator.ok) {
      expect(missingIndicator.error.message).not.toContain("audience");
      expect(missingIndicator.error.message).toContain("indicator");
    }

    plan = await edit(plan, {
      audience: { summary: "", segments: [] },
      indicators: [
        {
          metric: "Qualified leads",
          target: "20 a month",
          measurement: "Form",
        },
      ],
    });
    const missingAudience = await approve(plan.item.id);
    expect(missingAudience.ok).toBe(false);
    if (!missingAudience.ok)
      expect(missingAudience.error.message).toContain("target audience");

    plan = await edit(plan, {
      audience: { summary: "", segments: ["Hotel managers"] },
    });
    expect((await approve(plan.item.id)).ok).toBe(true);
    const stored = await prisma.contentItem.findUniqueOrThrow({
      where: { id: plan.item.id },
    });
    expect(stored.status).toBe("APPROVED");
    const blockedEvents = await prisma.activityEvent.count({
      where: { subjectId: plan.item.id, kind: "content.status" },
    });
    expect(blockedEvents).toBe(1);
  });

  it("keeps the other workflow steps open for an incomplete plan", async () => {
    const plan = await newPlan();
    const back = await changeContentStatus(prisma, {
      userId: OWNER,
      itemId: plan.item.id,
      expectedStatus: "DRAFT",
      status: "IDEA",
    });
    expect(back.ok).toBe(true);
  });

  it("rejects a stale save and another account's project", async () => {
    const plan = await newPlan();
    await edit(plan, { timeline: "Q1" });
    const stale = await saveStrategyPlan(prisma, {
      userId: OWNER,
      projectId: PROJECT,
      itemId: plan.item.id,
      expectedCurrentVersionId: plan.item.currentVersionId!,
      snapshot: plan.plan,
    });
    expect(stale).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    const foreign = await createStrategyPlan(prisma, {
      userId: "someone-else",
      projectId: PROJECT,
      objective: "SALES",
    });
    expect(foreign).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});
