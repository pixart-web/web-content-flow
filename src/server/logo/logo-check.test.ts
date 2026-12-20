import { describe, expect, it } from "vitest";

import {
  initialsOf,
  type LogoSpec,
  parseLogoSvg,
  renderLogoSvg,
} from "@/domain/logo/logo-spec";

import { checkLogoSvg } from "./logo-check";

// Fase 09 (doc 61): reopen the exported SVG and check transparency and
// scale.
const spec: LogoSpec = {
  version: 1,
  name: "Forno Azul",
  initials: initialsOf("Forno Azul"),
  shape: "hexagon",
  layout: "horizontal",
  font: "serif",
  primary: "#1D4ED8",
  secondary: "#FFFFFF",
};

describe("logo studio (fase 09)", () => {
  it("reopens the exported SVG as the same editable spec", () => {
    const svg = renderLogoSvg(spec);
    expect(parseLogoSvg(svg)).toEqual(spec);
    expect(spec.initials).toBe("FA");
    const tricky = { ...spec, name: 'A&B <"Co">' };
    expect(parseLogoSvg(renderLogoSvg(tricky))).toEqual(tricky);
    expect(parseLogoSvg("<svg/>")).toBeNull();
  });

  it("passes transparency and scale for every layout and shape", async () => {
    for (const layout of ["icon", "horizontal", "stacked"] as const)
      for (const shape of ["circle", "rounded", "hexagon", "none"] as const) {
        const result = await checkLogoSvg(
          renderLogoSvg({ ...spec, layout, shape }),
        );
        expect(result.issues, `${layout}/${shape}`).toEqual([]);
        expect(result.renders.map((r) => r.width)).toEqual([32, 256, 1024]);
      }
  }, 60_000);

  it("rejects a logo with a background, a fixed size or a bitmap", async () => {
    const svg = renderLogoSvg(spec);
    const withBackground = svg.replace(
      "</metadata>",
      '</metadata><rect width="100%" height="100%" fill="#ffffff"/>',
    );
    expect((await checkLogoSvg(withBackground)).issues).toContain(
      "The background is not transparent.",
    );
    const fixed = svg.replace("<svg ", '<svg width="300" height="100" ');
    expect((await checkLogoSvg(fixed)).issues).toContain(
      "The SVG has a fixed pixel size.",
    );
    const bitmap = svg.replace(
      "</svg>",
      '<image href="data:image/png;base64,AA==" width="1" height="1"/></svg>',
    );
    expect((await checkLogoSvg(bitmap)).issues).toContain(
      "The SVG embeds a bitmap or HTML, so it is not pure vector.",
    );
  }, 60_000);
});
