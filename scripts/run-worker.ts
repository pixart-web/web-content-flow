import "./local-node-env";
import { randomUUID } from "node:crypto";

import { createPrismaClient } from "../src/server/db/create-prisma-client";
import { getServerEnv } from "../src/lib/env/server";
import {
  indexPendingKnowledge,
  knowledgeIndexerConfig,
} from "../src/server/knowledge/indexer";
import { runDueScheduledTasks } from "../src/server/automation/scheduler";
import { pruneNotifications } from "../src/server/notifications/notification-service";
import { processNextJob } from "../src/workers/generation-worker";

const once = process.argv.includes("--once");
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const prisma = createPrismaClient(databaseUrl);
let shuttingDown = false;
let heartbeat: ReturnType<typeof setInterval> | undefined;
const workerId = `worker-${randomUUID()}`;
let lastSchedulerTick = 0;
let lastPrune = 0;

// Scheduled tasks (automation) run when the worker is idle, at most every
// 30 seconds; read notifications older than 90 days are pruned daily.
async function schedulerTick() {
  const now = Date.now();
  if (now - lastSchedulerTick < 30_000) return 0;
  lastSchedulerTick = now;
  const ran = await runDueScheduledTasks(prisma).catch(() => {
    console.error(JSON.stringify({ event: "scheduler.tick_failed" }));
    return 0;
  });
  if (now - lastPrune > 86_400_000) {
    lastPrune = now;
    await pruneNotifications(prisma).catch(() => 0);
  }
  return ran;
}

async function recordHeartbeat(state: "running" | "draining") {
  const release = process.env.APP_RELEASE?.slice(0, 100) ?? null;
  await prisma.workerHeartbeat.upsert({
    where: { workerId },
    create: {
      workerId,
      state,
      release,
    },
    update: { state, release },
  });
}

for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    shuttingDown = true;
  });

// Desktop supervisor (Electron utilityProcess): it asks for a drain with a
// message, because utilityProcess.kill() would end the worker mid-job.
type ParentPort = {
  on(event: "message", listener: (message: { data: unknown }) => void): void;
};
const parentPort = (process as typeof process & { parentPort?: ParentPort })
  .parentPort;
parentPort?.on("message", ({ data }) => {
  if ((data as { type?: unknown } | null)?.type === "shutdown")
    shuttingDown = true;
});

async function run() {
  try {
    await recordHeartbeat("running");
    heartbeat = setInterval(() => {
      void recordHeartbeat(shuttingDown ? "draining" : "running").catch(() => {
        console.error(JSON.stringify({ event: "worker.heartbeat_failed" }));
      });
      // Operational stdout is consumed by the process supervisor.
      // eslint-disable-next-line no-console
      console.log(
        JSON.stringify({
          event: "worker.heartbeat",
          state: shuttingDown ? "draining" : "running",
        }),
      );
    }, 30_000);
    do {
      if (shuttingDown) break;
      let processed = await processNextJob(prisma, workerId);
      // L6: index client knowledge while there is no generation job.
      const knowledge = knowledgeIndexerConfig(getServerEnv());
      if (!processed && knowledge && !shuttingDown)
        processed =
          (await indexPendingKnowledge(prisma, knowledge).catch(() => {
            console.error(JSON.stringify({ event: "knowledge.index_failed" }));
            return 0;
          })) > 0;
      if (!processed && !shuttingDown) processed = (await schedulerTick()) > 0;
      if (once) break;
      await new Promise((resolve) =>
        setTimeout(resolve, processed ? 250 : 2_000),
      );
    } while (true);
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    await prisma.$disconnect();
  }
}

run()
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "Worker failed.";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(() => {
    // An open parentPort keeps the process alive after the drain.
    if (parentPort) process.exit();
  });
