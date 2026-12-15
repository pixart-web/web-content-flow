import { describe, expect, it } from "vitest";

import { auditAltText, auditImageAlt } from "./alt-text";

describe("ALT text audit", () => {
  it("flags missing, file-name and filler ALT text", () => {
    expect(
      auditImageAlt({ id: "1", name: "a.png", altText: null }).status,
    ).toBe("fail");
    expect(
      auditImageAlt({ id: "1", name: "a.png", altText: "hero.jpg" }).status,
    ).toBe("fail");
    expect(
      auditImageAlt({
        id: "1",
        name: "a.png",
        altText: "Image of a red shoe on stone steps",
      }).status,
    ).toBe("warn");
    expect(
      auditImageAlt({
        id: "1",
        name: "a.png",
        altText: "Red leather shoe on stone steps",
      }).status,
    ).toBe("pass");
    expect(
      auditImageAlt({ id: "1", name: "a.png", altText: "x".repeat(130) })
        .status,
    ).toBe("warn");
  });

  it("summarises the project and catches duplicates", () => {
    const result = auditAltText([
      { id: "1", name: "a.png", altText: "Red leather shoe on stone steps" },
      { id: "2", name: "b.png", altText: "red leather shoe on stone steps" },
      { id: "3", name: "c.png", altText: null },
    ]);
    expect(result.check.status).toBe("fail");
    expect(result.images[0]?.status).toBe("warn");
    expect(result.check.detail).toContain("1 image(s) need ALT text");
    expect(auditAltText([]).check.status).toBe("pass");
  });
});
