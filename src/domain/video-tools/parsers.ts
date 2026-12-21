import { z } from "zod";

// What the local video tools print, read defensively: a tool that changes
// its output must fail here with a clear message, not deeper in the app.

// The JSON object a CLI prints last (some print progress lines before it).
export function lastJson(stdout: string): unknown {
  const end = stdout.lastIndexOf("}");
  if (end < 0) throw new Error("The tool printed no JSON.");
  for (let start = stdout.lastIndexOf("{", end); start >= 0;) {
    try {
      return JSON.parse(stdout.slice(start, end + 1));
    } catch {
      start = start > 0 ? stdout.lastIndexOf("{", start - 1) : -1;
    }
  }
  throw new Error("The tool's JSON could not be read.");
}

const srtTime = (value: string) => {
  const m = value.match(/^(\d+):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return Number.NaN;
  return (
    Number(m[1]) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number(m[4]!.padEnd(3, "0")) / 1000
  );
};

const autoclipRun = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  error_code: z.string().optional(),
  project_id: z.string().optional(),
  clips: z
    .array(
      z.object({
        id: z.union([z.string(), z.number()]),
        start_time: z.string(),
        end_time: z.string(),
        score: z.number().optional(),
      }),
    )
    .optional(),
  elapsed_sec: z.number().optional(),
});

export function parseAutoclipRun(stdout: string) {
  const data = autoclipRun.parse(lastJson(stdout));
  if (!data.ok || !data.project_id)
    return {
      ok: false as const,
      // AutoClip writes its messages in Chinese: keep the code then.
      error:
        data.error && !/[\u3400-\u9fff]/.test(data.error)
          ? data.error.slice(0, 300)
          : `refused the video (${data.error_code ?? "no project was made"})`,
    };
  return {
    ok: true as const,
    projectId: data.project_id,
    seconds: data.elapsed_sec ?? null,
    clips: (data.clips ?? []).map((clip) => {
      const start = srtTime(clip.start_time);
      const end = srtTime(clip.end_time);
      return {
        id: String(clip.id),
        start,
        end,
        duration: end - start,
        score: clip.score ?? null,
      };
    }),
  };
}

const autoclipExport = z.object({
  ok: z.boolean(),
  exports: z.array(
    z.object({
      ok: z.boolean(),
      path: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      duration_sec: z.number().optional(),
    }),
  ),
});

export function parseAutoclipExport(stdout: string) {
  const data = autoclipExport.parse(lastJson(stdout));
  return {
    ok: data.ok,
    files: data.exports
      .filter((item) => item.ok && item.path)
      .map((item) => item.path!),
    sizes: data.exports
      .filter((item) => item.ok)
      .map((item) => ({
        width: item.width ?? null,
        height: item.height ?? null,
        seconds: item.duration_sec ?? null,
      })),
  };
}

const breakdown = z.object({
  summary: z.object({
    duration: z.number(),
    shots: z.number(),
    verdict: z.string(),
    confidence: z.number().optional(),
  }),
  shots: z.array(
    z.object({
      id: z.string(),
      start: z.number(),
      end: z.number(),
      verdict: z.string().optional(),
      transition_in: z.string().optional(),
    }),
  ),
});

export function parseBreakdown(json: string) {
  const data = breakdown.parse(JSON.parse(json));
  return {
    duration: data.summary.duration,
    verdict: data.summary.verdict.slice(0, 300),
    confidence: data.summary.confidence ?? null,
    shots: data.shots.map((shot) => ({
      id: shot.id,
      start: shot.start,
      end: shot.end,
      duration: Math.round((shot.end - shot.start) * 1000) / 1000,
      kind: shot.verdict ?? "unknown",
      transition: shot.transition_in ?? "cut",
    })),
  };
}

const deliveryCheck = z.object({
  platform: z.string().nullable().optional(),
  ok: z.boolean(),
  failed: z.number().optional(),
  warnings: z.number().optional(),
  checks: z.array(
    z.object({
      check: z.string(),
      status: z.enum(["PASS", "WARN", "FAIL", "SKIP", "INFO"]),
      value: z.union([z.string(), z.number()]).nullable().optional(),
      expected: z.union([z.string(), z.number()]).nullable().optional(),
      fix: z.string().nullable().optional(),
    }),
  ),
});

export function parseDeliveryCheck(stdout: string) {
  const data = deliveryCheck.parse(lastJson(stdout));
  return {
    platform: data.platform ?? null,
    ok: data.ok,
    checks: data.checks.map((item) => ({
      label: `${item.check}: ${item.value ?? "—"}${item.expected ? ` (expected ${item.expected})` : ""}`,
      status: item.status,
      fix: item.status === "PASS" ? null : (item.fix ?? null),
    })),
  };
}
