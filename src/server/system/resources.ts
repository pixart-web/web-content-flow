import "server-only";

import { statfs } from "node:fs/promises";
import { cpus, freemem, loadavg, totalmem } from "node:os";

import { getServerEnv } from "@/lib/env/server";
import { mediaRoot } from "@/server/video/media-store";

export type ResourceSnapshot = {
  takenAt: string;
  memory: { totalBytes: number; freeBytes: number; appBytes: number };
  cpu: { cores: number; load1: number; load5: number; model: string };
  disk: { freeBytes: number; totalBytes: number } | null;
  model: {
    configured: string | null;
    reachable: boolean;
    loaded: {
      name: string;
      sizeBytes: number;
      vramBytes: number;
      expiresAt: string | null;
    }[];
  };
};

/** A point-in-time view of this computer: memory, processor load, free disk
 * where files are stored, and the models the local runtime has in memory. */
export async function resourceSnapshot(): Promise<ResourceSnapshot> {
  const env = getServerEnv();
  const disk = await statfs(mediaRoot())
    .catch(() => statfs(process.cwd()))
    .then((s) => ({
      freeBytes: s.bavail * s.bsize,
      totalBytes: s.blocks * s.bsize,
    }))
    .catch(() => null);
  let reachable = false;
  let loaded: ResourceSnapshot["model"]["loaded"] = [];
  if (env.AI_OLLAMA_BASE_URL) {
    try {
      const response = await fetch(new URL("/api/ps", env.AI_OLLAMA_BASE_URL), {
        signal: AbortSignal.timeout(2000),
      });
      reachable = response.ok;
      const body = (await response.json()) as {
        models?: {
          name: string;
          size?: number;
          size_vram?: number;
          expires_at?: string;
        }[];
      };
      loaded = (body.models ?? []).map((m) => ({
        name: m.name,
        sizeBytes: m.size ?? 0,
        vramBytes: m.size_vram ?? 0,
        expiresAt: m.expires_at ?? null,
      }));
    } catch {
      reachable = false;
    }
  }
  const [load1 = 0, load5 = 0] = loadavg();
  const list = cpus();
  return {
    takenAt: new Date().toISOString(),
    memory: {
      totalBytes: totalmem(),
      freeBytes: freemem(),
      appBytes: process.memoryUsage().rss,
    },
    cpu: { cores: list.length, load1, load5, model: list[0]?.model ?? "" },
    disk,
    model: { configured: env.AI_OLLAMA_MODEL ?? null, reachable, loaded },
  };
}
