import { describe, expect, it } from "vitest";

import { runWithBudget } from "./budget";

const step = (
  id: string,
  estimate: number,
  cost = estimate,
  log?: string[],
) => ({
  id,
  estimate,
  run: async () => {
    log?.push(id);
    return { cost };
  },
});

describe("agent budget (fase 39)", () => {
  it("runs a plan and stops when the next step would pass the limit", async () => {
    const log: string[] = [];
    const run = await runWithBudget(
      [
        step("brief", 10, 10, log),
        step("copy", 30, 28, log),
        step("images", 50, 50, log),
        step("video", 200, 200, log),
      ],
      100,
    );
    expect(run.status).toBe("stopped_at_budget");
    expect(run.spent).toBe(88);
    expect(run.spent).toBeLessThanOrEqual(100);
    expect(log).toEqual(["brief", "copy", "images"]);
    expect(run.skipped).toEqual(["video"]);
  });

  it("stops when the real cost reaches the limit and reports a failed step", async () => {
    const log: string[] = [];
    const over = await runWithBudget(
      [step("a", 10, 60, log), step("b", 10, 45, log), step("c", 1, 1, log)],
      100,
    );
    expect(over.status).toBe("stopped_at_budget");
    expect(log).toEqual(["a", "b"]);
    const failed = await runWithBudget(
      [
        step("a", 1),
        {
          id: "b",
          estimate: 1,
          run: async () => {
            throw new Error("Model missing");
          },
        },
        step("c", 1),
      ],
      10,
    );
    expect(failed).toMatchObject({
      status: "failed",
      error: "Model missing",
      skipped: ["c"],
    });
    expect(await runWithBudget([step("a", 5), step("b", 5)], 10)).toMatchObject(
      { status: "completed", spent: 10 },
    );
  });
});
