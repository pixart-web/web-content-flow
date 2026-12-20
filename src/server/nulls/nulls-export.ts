import { createHash } from "node:crypto";

// Fase 24 (Nulls Integration): WCF hands a finished cut to the Nulls
// editor. The contract here is WCF's side: one export per (document,
// revision) — an idempotency key Nulls must honour — retried while Nulls is
// unavailable and resumed later, so a cut is never exported twice.
// Nulls' own API is not defined yet; `NullsClient` is the seam.

export type ExportRequest = Readonly<{
  documentId: string;
  revision: number;
  file: string;
  title: string;
}>;

export interface NullsClient {
  // Must return the same exportId for the same key.
  submit(key: string, request: ExportRequest): Promise<{ exportId: string }>;
}

export class NullsUnavailableError extends Error {}

export type ExportState =
  | {
      status: "pending";
      attempts: number;
      nextAttemptAt: number;
      lastError?: string;
    }
  | { status: "done"; attempts: number; exportId: string };

export const exportKey = (request: ExportRequest) =>
  createHash("sha256")
    .update(`${request.documentId}:${request.revision}`)
    .digest("hex")
    .slice(0, 32);

export const RETRY_DELAYS_MS = [5_000, 30_000, 120_000, 600_000];

export class NullsExportQueue {
  private readonly states = new Map<
    string,
    { request: ExportRequest; state: ExportState }
  >();

  constructor(
    private readonly client: NullsClient,
    private readonly now: () => number = Date.now,
  ) {}

  enqueue(request: ExportRequest) {
    const key = exportKey(request);
    // The same cut queued again is the same export.
    if (!this.states.has(key))
      this.states.set(key, {
        request,
        state: { status: "pending", attempts: 0, nextAttemptAt: 0 },
      });
    return key;
  }

  state(key: string) {
    return this.states.get(key)?.state ?? null;
  }

  // Runs the exports that are due; returns how many were sent.
  async tick() {
    let sent = 0;
    for (const [key, entry] of this.states) {
      const state = entry.state;
      if (state.status !== "pending" || state.nextAttemptAt > this.now())
        continue;
      try {
        const { exportId } = await this.client.submit(key, entry.request);
        entry.state = {
          status: "done",
          attempts: state.attempts + 1,
          exportId,
        };
        sent += 1;
      } catch (error) {
        const attempts = state.attempts + 1;
        entry.state = {
          status: "pending",
          attempts,
          nextAttemptAt:
            this.now() +
            RETRY_DELAYS_MS[
              Math.min(attempts - 1, RETRY_DELAYS_MS.length - 1)
            ]!,
          lastError:
            error instanceof Error ? error.message : "Nulls did not answer.",
        };
      }
    }
    return sent;
  }
}
