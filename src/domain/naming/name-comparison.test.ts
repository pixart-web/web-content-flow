import { describe, expect, it } from "vitest";

import { compareNames, editDistance } from "./name-comparison";

// Fase 08 (doc 61): compare three names against the brief and flag the
// brand checks that are still pending.
const brief = {
  businessDescription: "A family bakery that bakes sourdough bread in Porto",
  productOrService: "Sourdough bread and pastries",
  keywords: ["sourdough", "bakery", "Porto"],
  competitors: ["Padaria Portuguesa", "Forno Doce"],
};

describe("name comparison (fase 08)", () => {
  it("ranks three names by the brief and explains each score", () => {
    const result = compareNames(
      ["Massa Mãe", "Sourdo Porto", "Xkrptlvz Group"],
      brief,
    );
    expect(result).toHaveLength(3);
    expect(result[0]!.name).toBe("Sourdo Porto");
    expect(result.at(-1)!.name).toBe("Xkrptlvz Group");
    for (const assessment of result) {
      expect(assessment.criteria).toHaveLength(5);
      expect(assessment.total).toBe(
        assessment.criteria.reduce((sum, c) => sum + c.score, 0),
      );
      for (const criterion of assessment.criteria)
        expect(criterion.note.length).toBeGreaterThan(0);
    }
    expect(result.at(-1)!.warnings.join(" ")).toContain("Easy to say");
  });

  it("always flags trademark, domain, social and language checks as pending", () => {
    for (const assessment of compareNames(
      ["Massa Mãe", "Forno Azul", "Lumi"],
      brief,
    )) {
      expect(assessment.pending.map((check) => check.id)).toEqual([
        "trademark",
        "domain",
        "social",
        "language",
      ]);
      expect(
        assessment.pending.every((check) => check.status === "pending"),
      ).toBe(true);
    }
    const [massa] = compareNames(["Massa Mãe"], brief);
    expect(massa!.pending[1]!.how).toContain("massamae.pt");
  });

  it("marks a name too close to a competitor and drops duplicates", () => {
    const result = compareNames(
      ["Forno Doce", "forno doce", "Fornodoce"],
      brief,
    );
    expect(result).toHaveLength(2);
    for (const assessment of result)
      expect(assessment.criteria.find((c) => c.id === "distinct")!.score).toBe(
        0,
      );
    expect(editDistance("Forno Doce", "Fornodoce")).toBe(0);
  });
});
