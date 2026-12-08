import { describe, expect, it } from "vitest";

import { ClientInputSchema, groupByClient } from "./clients";

describe("clients", () => {
  it("normalises the website and drops empty fields", () => {
    expect(
      ClientInputSchema.parse({
        name: " Acme ",
        website: "acme.pt/",
        notes: "",
      }),
    ).toEqual({ name: "Acme", website: "https://acme.pt" });
    expect(ClientInputSchema.safeParse({ name: "", website: "" }).success).toBe(
      false,
    );
  });

  it("groups projects by client and puts unassigned last", () => {
    const groups = groupByClient([
      { id: "1", client: null },
      { id: "2", client: { id: "b", name: "Zeta" } },
      { id: "3", client: { id: "a", name: "Alpha" } },
      { id: "4", client: { id: "a", name: "Alpha" } },
    ]);
    expect(groups.map((group) => [group.name, group.items.length])).toEqual([
      ["Alpha", 2],
      ["Zeta", 1],
      ["No client", 1],
    ]);
  });
});
