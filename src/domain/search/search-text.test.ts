import { describe, expect, it } from "vitest";

import {
  likePattern,
  matches,
  normalizeQuery,
  snapshotText,
  snippet,
} from "./search-text";

describe("global search text", () => {
  it("normalises and escapes the query", () => {
    expect(normalizeQuery("  calçado   urbano ")).toBe("calçado urbano");
    expect(normalizeQuery(42)).toBe("");
    expect(likePattern("50%_off")).toBe("%50\\%\\_off%");
  });

  it("extracts visible text from a snapshot", () => {
    const text = snapshotText({
      id: "x1",
      provenance: { model: "secret-model" },
      hero: { headline: "Walk the city" },
      sections: [{ id: "s", body: "Comfort first" }],
    });
    expect(text).toContain("Walk the city");
    expect(text).toContain("Comfort first");
    expect(text).not.toContain("secret-model");
  });

  it("builds a snippet around the match, ignoring accents", () => {
    const text = `${"a ".repeat(100)}Calçado urbano para a cidade ${"b ".repeat(100)}`;
    const result = snippet(text, "calcado");
    expect(result).toContain("Calçado urbano");
    expect(result.startsWith("…")).toBe(true);
    expect(matches("Calçado", "calcado")).toBe(true);
  });
});
