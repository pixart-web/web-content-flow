import { describe, expect, it } from "vitest";

import {
  exportKey,
  type NullsClient,
  NullsExportQueue,
  NullsUnavailableError,
} from "./nulls-export";

// Fase 24 (doc 61): simulate Nulls being unavailable and resume a single
// export.
describe("Nulls export (fase 24)", () => {
  it("waits while Nulls is down and resumes exactly one export", async () => {
    let clock = 0;
    let up = false;
    const received = new Map<string, number>();
    const client: NullsClient = {
      async submit(key) {
        if (!up) throw new NullsUnavailableError("Nulls is not running.");
        received.set(key, (received.get(key) ?? 0) + 1);
        return { exportId: `nulls-${key.slice(0, 6)}` };
      },
    };
    const queue = new NullsExportQueue(client, () => clock);
    const request = {
      documentId: "cut-1",
      revision: 3,
      file: "/tmp/cut.mp4",
      title: "Bakery",
    };
    const key = queue.enqueue(request);
    expect(queue.enqueue({ ...request })).toBe(key);
    expect(await queue.tick()).toBe(0);
    expect(queue.state(key)).toMatchObject({
      status: "pending",
      attempts: 1,
      nextAttemptAt: 5000,
      lastError: "Nulls is not running.",
    });
    clock = 1000;
    expect(await queue.tick()).toBe(0);
    expect(queue.state(key)).toMatchObject({ attempts: 1 });
    clock = 5000;
    await queue.tick();
    expect(queue.state(key)).toMatchObject({
      attempts: 2,
      nextAttemptAt: 35000,
    });
    up = true;
    clock = 35000;
    expect(await queue.tick()).toBe(1);
    expect(queue.state(key)).toEqual({
      status: "done",
      attempts: 3,
      exportId: `nulls-${key.slice(0, 6)}`,
    });
    clock = 999999;
    expect(await queue.tick()).toBe(0);
    queue.enqueue(request);
    expect(await queue.tick()).toBe(0);
    expect([...received.values()]).toEqual([1]);
    expect(exportKey({ ...request, revision: 4 })).not.toBe(key);
  });
});
