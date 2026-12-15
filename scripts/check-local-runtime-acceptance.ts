import { execFileSync } from "node:child_process";
import { statfsSync } from "node:fs";
import { totalmem } from "node:os";

import { z } from "zod";

import { probeRuntime } from "../src/server/ai/gateway/runtime-health";
import { OllamaProvider } from "../src/server/ai/providers/ollama-provider";

// Phase 02 acceptance (docs/technical/61): run local inference with every
// request confined to the loopback interface, then ask for a model that is
// not installed and recover. Measures time, peak Ollama memory and free disk.
// Never pulls a model: the installed list must be identical before and after.
//
//   pnpm ai:acceptance [model]      (default: gemma4:12b-it-qat)
//
// OLLAMA_BASE_URL overrides http://127.0.0.1:11434. Exit 1 on any failure.

const baseUrl = process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434";
const model = process.argv[2] ?? "gemma4:12b-it-qat";
const missingModel = "wcf-acceptance-missing:1b";

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const blocked: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(
    typeof input === "string" || input instanceof URL ? input : input.url,
  );
  if (!loopback.has(url.hostname)) {
    blocked.push(url.host);
    throw new Error(`Network blocked: ${url.host}`);
  }
  return realFetch(input, init);
}) as typeof fetch;

function ollamaRssMb(): number {
  try {
    const out = execFileSync("ps", ["-axo", "rss=,comm="], {
      encoding: "utf8",
    });
    const kb = out
      .split("\n")
      .filter((line) => /ollama/i.test(line))
      .reduce((sum, line) => sum + Number(line.trim().split(/\s+/)[0] ?? 0), 0);
    return Math.round(kb / 1024);
  } catch {
    return 0;
  }
}

function freeDiskGb(): number {
  const stats = statfsSync("/");
  return Math.round((stats.bavail * stats.bsize) / 1e9);
}

async function installedModels(): Promise<string> {
  const response = await fetch(new URL("api/tags", `${baseUrl}/`));
  const body = (await response.json()) as { models?: { name?: string }[] };
  return (body.models ?? [])
    .map((entry) => entry.name ?? "")
    .sort()
    .join(",");
}

const Output = z.object({
  headline: z.string().min(3),
  bullets: z.array(z.string().min(3)).length(3),
});
const provider = new OllamaProvider({
  baseUrl,
  structuredMode: "native_schema",
});

async function run(name: string) {
  let peakRssMb = ollamaRssMb();
  const sampler = setInterval(() => {
    peakRssMb = Math.max(peakRssMb, ollamaRssMb());
  }, 250);
  const startedAt = performance.now();
  try {
    const result = await provider.generateStructured(
      {
        input: {},
        requestId: "phase-02-acceptance",
        model: name,
        promptVersion: "acceptance-1",
        schemaVersion: "1",
        systemInstructions:
          "Escreve em português europeu. Responde só com o JSON pedido.",
        userMessage:
          "Título e três vantagens de uma padaria de bairro que abre às 6h.",
        maximumOutputTokens: 400,
        timeoutMs: 180_000,
      },
      Output,
    );
    return {
      ok: true as const,
      ms: Math.round(performance.now() - startedAt),
      peakRssMb,
      data: result.data,
    };
  } catch (error: unknown) {
    return {
      ok: false as const,
      ms: Math.round(performance.now() - startedAt),
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearInterval(sampler);
  }
}

async function main() {
  const modelsBefore = await installedModels();
  const diskBefore = freeDiskGb();
  const checks: [string, boolean, string][] = [];

  const health = await probeRuntime({ runtimeKey: "ollama", baseUrl, model });
  checks.push([
    "runtime serves the model",
    health.status === "ok",
    health.status,
  ]);

  const cold = await run(model);
  checks.push([
    "cold inference",
    cold.ok,
    cold.ok ? `${cold.ms} ms, peak ${cold.peakRssMb} MB` : cold.error,
  ]);
  const warm = await run(model);
  checks.push([
    "warm inference",
    warm.ok,
    warm.ok ? `${warm.ms} ms, peak ${warm.peakRssMb} MB` : warm.error,
  ]);

  const missing = await probeRuntime({
    runtimeKey: "ollama",
    baseUrl,
    model: missingModel,
  });
  checks.push([
    "missing model is reported",
    missing.status === "model_missing",
    missing.status,
  ]);
  const missingRun = await run(missingModel);
  checks.push([
    "missing model fails cleanly",
    !missingRun.ok,
    missingRun.ok ? "unexpected success" : missingRun.error,
  ]);

  const recovered = await run(model);
  checks.push([
    "recovers after the failure",
    recovered.ok,
    recovered.ok ? `${recovered.ms} ms` : recovered.error,
  ]);

  checks.push([
    "no model was pulled",
    (await installedModels()) === modelsBefore,
    "",
  ]);
  checks.push([
    "no request left the machine",
    blocked.length === 0,
    blocked.join(", "),
  ]);

  console.warn(
    `model ${model} · memory ${Math.round(totalmem() / 2 ** 30)} GB · free disk ${diskBefore} → ${freeDiskGb()} GB`,
  );
  for (const [label, passed, detail] of checks)
    console.warn(`${passed ? "PASS" : "FAIL"}  ${label.padEnd(30)} ${detail}`);
  if (cold.ok) console.warn(JSON.stringify(cold.data));
  process.exitCode = checks.every(([, passed]) => passed) ? 0 : 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
});
