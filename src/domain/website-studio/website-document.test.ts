import { describe, expect, it } from "vitest";

import {
  duplicatePage,
  openWebsiteDocument,
  serializeWebsiteDocument,
  websiteAssetIds,
  type WebsiteDocument,
} from "./website-document";

// The minimal example from docs/technical/63.
const minimal = {
  schemaVersion: 1,
  pages: [
    {
      id: "home",
      path: "/",
      sections: [{ id: "hero", type: "banner", image: "a1" }],
    },
  ],
};

function ok(raw: unknown): WebsiteDocument {
  const result = openWebsiteDocument(raw);
  if (result.status !== "ok")
    throw new Error(`expected ok, got ${JSON.stringify(result)}`);
  return result.document;
}

function counter() {
  let n = 0;
  return (kind: "page" | "section") => `${kind}-${++n}`;
}

describe("WS-A1 website document", () => {
  it("accepts the minimal example from the architecture document", () => {
    expect(websiteAssetIds(ok(minimal))).toEqual(["a1"]);
  });

  it("duplicates a page with new page and section ids", () => {
    const doc = ok(minimal);
    const next = duplicatePage(doc, "home", "/landing", counter());
    expect(next.pages).toHaveLength(2);
    const copy = next.pages[1]!;
    expect(copy).toMatchObject({ id: "page-1", path: "/landing" });
    expect(copy.sections[0]).toEqual({
      id: "section-2",
      type: "banner",
      image: "a1",
    });
    // Original untouched; the copy survives a save and reopen.
    expect(doc.pages).toHaveLength(1);
    expect(ok(JSON.parse(serializeWebsiteDocument(next)))).toEqual(next);
  });

  it("rejects a duplicate onto a route that is already used", () => {
    expect(() => duplicatePage(ok(minimal), "home", "/", counter())).toThrow(
      /already used/,
    );
  });

  it("rejects colliding routes, page ids and section ids when opening", () => {
    const page = minimal.pages[0]!;
    const result = openWebsiteDocument({
      schemaVersion: 1,
      pages: [page, { ...page, id: "home" }],
    });
    expect(result.status).toBe("invalid");
    if (result.status === "invalid") {
      const text = result.issues.join("\n");
      expect(text).toMatch(/Route "\/" is already used/);
      expect(text).toMatch(/Duplicate page id "home"/);
      expect(text).toMatch(/Duplicate section id "hero"/);
    }
  });

  it("validates section properties by type", () => {
    const withSection = (section: unknown) => ({
      schemaVersion: 1,
      pages: [{ id: "home", path: "/", sections: [section] }],
    });
    expect(
      openWebsiteDocument(withSection({ id: "x", type: "unknown" })).status,
    ).toBe("invalid");
    expect(
      openWebsiteDocument(
        withSection({
          id: "c",
          type: "cta",
          label: "Go",
          href: "javascript:alert(1)",
        }),
      ).status,
    ).toBe("invalid");
    expect(
      openWebsiteDocument(
        withSection({ id: "c", type: "cta", label: "Go", href: "/contact" }),
      ).status,
    ).toBe("ok");
  });

  it("rejects unsafe or malformed routes", () => {
    for (const path of ["/../etc", "about", "/About", "/a/", "//x"])
      expect(
        openWebsiteDocument({
          schemaVersion: 1,
          pages: [{ id: "p", path, sections: [] }],
        }).status,
        path,
      ).toBe("invalid");
  });

  it("keeps an unknown version untouched and reports it", () => {
    const old = { pages: [] };
    expect(openWebsiteDocument(old)).toEqual({
      status: "unsupported_version",
      version: undefined,
      raw: old,
    });
  });
});
