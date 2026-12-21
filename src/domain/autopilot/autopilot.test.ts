import { describe, expect, it } from "vitest";

import { MemoryLedger, onTrigger, scheduleCampaign } from "./autopilot";

const campaign = {
  id: "winter",
  status: "APPROVED",
  items: [
    { id: "post-1", status: "APPROVED", channel: "instagram", title: "Boots" },
    { id: "post-2", status: "APPROVED", channel: "wordpress", title: "Guide" },
    { id: "post-3", status: "DRAFT", channel: "linkedin", title: "Draft" },
  ],
};

describe("autopilot scheduling (fase 37)", () => {
  it("only schedules approved campaigns and items", () => {
    expect(scheduleCampaign({ ...campaign, status: "IN_REVIEW" }, []).ok).toBe(
      false,
    );
    expect(
      scheduleCampaign(campaign, [
        { itemId: "post-3", at: "2026-12-21T09:00:00Z" },
      ]),
    ).toMatchObject({
      ok: false,
      message: "Every scheduled item must be approved.",
    });
  });

  it("publishes once even when the event repeats or arrives concurrently", async () => {
    const schedule = scheduleCampaign(campaign, [
      { itemId: "post-1", at: "2026-12-21T09:00:00Z" },
      { itemId: "post-2", at: "2026-12-21T12:00:00Z" },
      { itemId: "post-1", at: "2026-12-21T09:00:00.000Z" },
    ]);
    if (!schedule.ok) throw new Error(schedule.message);
    expect(schedule.publications).toHaveLength(2);
    const ledger = new MemoryLedger();
    const remote: string[] = [];
    let failNext = true;
    const publish = async (p: { key: string; channel: string }) => {
      if (p.channel === "wordpress" && failNext) {
        failNext = false;
        throw new Error("Site timed out");
      }
      remote.push(p.key);
      return { remoteId: `r-${remote.length}` };
    };
    // 10:00 — only the 09:00 post is due; the same event three times, two at once.
    const [a, b] = await Promise.all([
      onTrigger(
        { at: "2026-12-21T10:00:00Z" },
        schedule.publications,
        ledger,
        publish,
      ),
      onTrigger(
        { at: "2026-12-21T10:00:00Z" },
        schedule.publications,
        ledger,
        publish,
      ),
    ]);
    await onTrigger(
      { at: "2026-12-21T10:00:00Z" },
      schedule.publications,
      ledger,
      publish,
    );
    expect([...a.sent, ...b.sent]).toEqual([
      "winter:post-1:2026-12-21T09:00:00.000Z",
    ]);
    // 12:00 — the WordPress post fails once, and the repeated event retries it.
    const first = await onTrigger(
      { at: "2026-12-21T12:00:00Z" },
      schedule.publications,
      ledger,
      publish,
    );
    expect(first.failed).toHaveLength(1);
    await onTrigger(
      { at: "2026-12-21T12:00:00Z" },
      schedule.publications,
      ledger,
      publish,
    );
    await onTrigger(
      { at: "2026-12-21T12:00:01Z" },
      schedule.publications,
      ledger,
      publish,
    );
    expect(remote).toEqual([
      "winter:post-1:2026-12-21T09:00:00.000Z",
      "winter:post-2:2026-12-21T12:00:00.000Z",
    ]);
    expect(ledger.done.size).toBe(2);
  });
});
