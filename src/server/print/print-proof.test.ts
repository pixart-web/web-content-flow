import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { brandKitFromProfile } from "@/domain/graphic/brand-kit";
import {
  layoutComposition,
  renderCompositionSvg,
} from "@/domain/graphic/composition";

import { buildPrintProofPdf, preflightPdf } from "./print-proof";

// Fase 17 (doc 61): export an A4 proof and check size, bleed and fonts.
const kit = brandKitFromProfile({
  colorPalette: [
    { hex: "#1D4ED8", role: "Primary" },
    { hex: "#FFF8EE", role: "Background" },
  ],
});
const a4 = { id: "a4", label: "A4", width: 2480, height: 3508 };
const svg = renderCompositionSvg(
  layoutComposition(
    {
      title: "Open day at the bakery",
      body: "Saturday, 10 am to 4 pm.",
      cta: "Come by",
    },
    kit,
    a4,
  ),
);

describe("print proof (fase 17)", () => {
  it("exports an A4 PDF with 3 mm bleed, 300 dpi and no loose fonts", async () => {
    const pdf = await buildPrintProofPdf(svg, { title: "Open day" });
    const report = preflightPdf(pdf);
    expect(report.issues).toEqual([]);
    expect(report.pages).toBe(1);
    expect(report.trimMm).toEqual({ width: 210, height: 297 });
    expect(report.bleedMm).toBe(3);
    expect(report.imageDpi).toBeGreaterThanOrEqual(300);
    expect(report.fonts).toEqual([]);
    expect(pdf.subarray(0, 8).toString()).toBe("%PDF-1.6");
  }, 60_000);

  it("is a valid PDF for the system tools (macOS only)", async () => {
    if (process.platform !== "darwin") return;
    const dir = mkdtempSync(join(tmpdir(), "proof-"));
    const file = join(dir, "proof.pdf");
    writeFileSync(file, await buildPrintProofPdf(svg));
    const info = execFileSync(
      "mdls",
      [
        "-name",
        "kMDItemPageWidth",
        "-name",
        "kMDItemPageHeight",
        "-name",
        "kMDItemNumberOfPages",
        file,
      ],
      { encoding: "utf8" },
    );
    // mdls can lag behind a new file; when it has data it must agree.
    if (!/kMDItemNumberOfPages\s+=\s+\(null\)/.test(info)) {
      expect(info).toMatch(/kMDItemNumberOfPages\s+=\s+1/);
    }
    const sips = execFileSync(
      "sips",
      ["-g", "pixelWidth", "-g", "pixelHeight", file],
      { encoding: "utf8" },
    );
    expect(sips).toMatch(/pixelWidth: \d+/);
  }, 60_000);

  it("reports a wrong size, a missing bleed and a font that is not embedded", () => {
    const fake = Buffer.from(
      "%PDF-1.4\n1 0 obj << /Type /Page /MediaBox [0 0 612 792] /TrimBox [0 0 612 792] >> endobj\n2 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n%%EOF",
      "latin1",
    );
    const report = preflightPdf(fake);
    expect(report.issues.join(" ")).toContain("not 210 × 297 mm");
    expect(report.issues.join(" ")).toContain("The bleed is 0 mm");
    expect(report.issues).toContain("The font Helvetica is not embedded.");
  });
});
