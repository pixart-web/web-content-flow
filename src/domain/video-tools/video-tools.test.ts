import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { brandKitFromProfile } from "@/domain/graphic/brand-kit";

import {
  lastJson,
  parseAutoclipExport,
  parseAutoclipRun,
  parseBreakdown,
  parseDeliveryCheck,
} from "./parsers";
import { titleCardHtml, titleCardIssues } from "./title-card";

const fixture = (name: string) =>
  readFileSync(join(__dirname, "fixtures", name), "utf8");

const kit = brandKitFromProfile({
  colorPalette: [
    { name: "Azul", hex: "#1D4ED8", role: "primary" },
    { name: "Mel", hex: "#F59E0B", role: "accent" },
  ],
  typographyRecommendations: ["Headings: Playfair Display (serif)"],
});

describe("title card for HyperFrames", () => {
  const input = {
    title: "Pão <fresco> & “quente”",
    subtitle: "Todas as manhãs",
    format: "vertical" as const,
    seconds: 4,
  };

  it("escapes the text and uses the brand kit, with no external script", () => {
    const html = titleCardHtml(kit, input);
    expect(html).toContain("Pão &lt;fresco&gt; &amp; “quente”");
    expect(html).not.toContain("<fresco>");
    expect(html).toContain("background:#1D4ED8");
    expect(html).toContain("background:#F59E0B");
    expect(html).toContain("'Playfair Display', Georgia");
    expect(html).toContain('data-width="1080" data-height="1920"');
    expect(html).toContain('data-duration="4"');
    expect(html).not.toMatch(/<script|https?:\/\//);
  });

  it("keeps a font name from breaking out of the CSS", () => {
    const html = titleCardHtml(
      {
        ...kit,
        headingFont: { name: "X';}</style><script>", role: "sans" },
      },
      input,
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("'Xstylescript', Helvetica");
  });

  it("refuses an empty title, a long one and a bad duration", () => {
    expect(titleCardIssues({ ...input, title: " " })).toContain(
      "Write a title.",
    );
    expect(titleCardIssues({ ...input, title: "x".repeat(81) })[0]).toMatch(
      /longer than 80/,
    );
    expect(titleCardIssues({ ...input, seconds: 30 })[0]).toMatch(/2 to 15/);
    expect(titleCardIssues(input)).toEqual([]);
  });
});

describe("tool output parsers", () => {
  it("reads the last JSON object after progress lines", () => {
    expect(lastJson('step 1\n{"a":{"b":1}}\nreal 0m1s')).toEqual({
      a: { b: 1 },
    });
    expect(() => lastJson("no json")).toThrow(/no JSON/);
  });

  it("reads an AutoClip run (real output, paths removed)", () => {
    const run = parseAutoclipRun(
      `AutoClip 1.8.0\n${JSON.stringify({
        ok: true,
        project_id: "p1",
        clips: [
          {
            id: "1",
            start_time: "00:00:00,000",
            end_time: "00:00:25,040",
            score: 0.75,
          },
        ],
        elapsed_sec: 87.6,
      })}`,
    );
    expect(run).toEqual({
      ok: true,
      projectId: "p1",
      seconds: 87.6,
      clips: [{ id: "1", start: 0, end: 25.04, duration: 25.04, score: 0.75 }],
    });
    expect(parseAutoclipRun('{"ok": false, "error": "no model"}')).toEqual({
      ok: false,
      error: "no model",
    });
  });

  it("keeps only the exports AutoClip finished", () => {
    const result = parseAutoclipExport(
      JSON.stringify({
        ok: true,
        exports: [
          { ok: true, path: "/a.mp4", width: 1080, height: 1920 },
          { ok: false },
        ],
      }),
    );
    expect(result.files).toEqual(["/a.mp4"]);
  });

  it("reads a REA Video breakdown (real output of the test video)", () => {
    const result = parseBreakdown(fixture("rea-breakdown.json"));
    expect(result.shots.map((s) => [s.start, s.end])).toEqual([
      [0, 8],
      [8, 16],
      [16, 24],
      [24, 25.867],
    ]);
    expect(result.verdict).toMatch(/code \/ template render/);
  });

  it("reads an ffmpeg-skill check and keeps the fix for what failed", () => {
    const result = parseDeliveryCheck(fixture("ffmpeg-skill-check.json"));
    expect(result.ok).toBe(false);
    const loudness = result.checks.find((c) => c.label.startsWith("loudness"));
    expect(loudness?.status).toBe("FAIL");
    expect(loudness?.fix).toBeTruthy();
    expect(
      result.checks.find((c) => c.label.startsWith("aspect"))?.fix,
    ).toBeNull();
  });
});
