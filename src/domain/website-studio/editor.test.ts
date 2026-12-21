import { describe, expect, it } from "vitest";

import {
  applyEdit,
  keyToMove,
  record,
  redo,
  startHistory,
  undo,
} from "./editor";
import {
  serializeWebsiteDocument,
  type WebsiteDocument,
  WebsiteDocumentV1Schema,
} from "./website-document";

const site: WebsiteDocument = WebsiteDocumentV1Schema.parse({
  schemaVersion: 1,
  pages: [
    {
      id: "home",
      path: "/",
      title: "Home",
      sections: [
        { id: "hero", type: "banner", heading: "Fresh bread" },
        { id: "intro", type: "text", body: "Every morning." },
        { id: "go", type: "cta", label: "Visit us", href: "/contact" },
      ],
    },
    {
      id: "contact",
      path: "/contact",
      sections: [{ id: "contact-body", type: "text", body: "Call us." }],
    },
  ],
});

const order = (doc: WebsiteDocument) => doc.pages[0]!.sections.map((s) => s.id);

function edit(doc: WebsiteDocument, op: Parameters<typeof applyEdit>[1]) {
  const result = applyEdit(doc, op);
  if (!result.ok) throw new Error(result.message);
  return result.doc;
}

describe("visual editor operations (WS-A3)", () => {
  it("moves a section by keyboard, and undo gives back the same document", () => {
    const before = serializeWebsiteDocument(site);
    let history = startHistory(site);
    const by = keyToMove({ key: "ArrowDown", altKey: true });
    expect(by).toBe(1);
    history = record(
      history,
      edit(history.present, { op: "move", sectionId: "hero", by: by! }),
    );
    expect(order(history.present)).toEqual(["intro", "hero", "go"]);
    // The original object was not touched.
    expect(serializeWebsiteDocument(site)).toBe(before);

    history = undo(history);
    expect(serializeWebsiteDocument(history.present)).toBe(before);
    history = redo(history);
    expect(order(history.present)).toEqual(["intro", "hero", "go"]);
  });

  it("refuses moves past either end and keys that are not moves", () => {
    expect(applyEdit(site, { op: "move", sectionId: "hero", by: -1 })).toEqual({
      ok: false,
      message: "This section is already first.",
    });
    expect(applyEdit(site, { op: "move", sectionId: "go", by: 1 })).toEqual({
      ok: false,
      message: "This section is already last.",
    });
    expect(keyToMove({ key: "ArrowDown", altKey: false })).toBeNull();
    expect(keyToMove({ key: "Enter", altKey: true })).toBeNull();
  });

  it("validates field edits and drops a cleared optional field", () => {
    const cleared = edit(site, {
      op: "update",
      sectionId: "hero",
      patch: { heading: "" },
    });
    expect(cleared.pages[0]!.sections[0]).toEqual({
      id: "hero",
      type: "banner",
    });
    expect(
      applyEdit(site, {
        op: "update",
        sectionId: "go",
        patch: { href: "javascript:alert(1)" },
      }).ok,
    ).toBe(false);
    // The id and type of a section cannot be changed through a patch.
    const kept = edit(site, {
      op: "update",
      sectionId: "intro",
      patch: { id: "x", type: "cta", body: "New." },
    });
    expect(kept.pages[0]!.sections[1]).toEqual({
      id: "intro",
      type: "text",
      body: "New.",
    });
  });

  it("adds a section with a fresh id after the selected one, and removes it", () => {
    const added = edit(site, {
      op: "add",
      pageId: "home",
      type: "text",
      afterId: "hero",
    });
    expect(order(added)).toEqual(["hero", "text-1", "intro", "go"]);
    const again = edit(added, { op: "add", pageId: "home", type: "text" });
    expect(order(again).at(-1)).toBe("text-2");
    expect(order(edit(again, { op: "remove", sectionId: "text-1" }))).toEqual([
      "hero",
      "intro",
      "go",
      "text-2",
    ]);
  });

  it("keeps a bounded undo history and clears redo after a new edit", () => {
    let history = startHistory(0);
    for (let i = 1; i <= 120; i++) history = record(history, i);
    expect(history.past).toHaveLength(100);
    history = undo(undo(history));
    expect(history.present).toBe(118);
    history = record(history, 999);
    expect(history.future).toEqual([]);
    expect(redo(history)).toBe(history);
  });
});
