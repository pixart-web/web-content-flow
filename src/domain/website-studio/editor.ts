import {
  type WebsiteDocument,
  WebsiteDocumentV1Schema,
  type WebsiteSection,
  WebsiteSectionSchema,
} from "./website-document";

// WS-A3 (docs/technical/63): the visual editor's operations. Every change is
// a pure function from one valid document to another, so the editor, its
// undo history and the tests share one definition of "an edit". Input
// documents are never modified.

export type SectionType = WebsiteSection["type"];

export type EditOp =
  | { op: "move"; sectionId: string; by: -1 | 1 }
  | { op: "update"; sectionId: string; patch: Record<string, unknown> }
  | { op: "add"; pageId: string; type: SectionType; afterId?: string }
  | { op: "remove"; sectionId: string }
  | { op: "page-title"; pageId: string; title: string };

export type EditResult =
  { ok: true; doc: WebsiteDocument } | { ok: false; message: string };

const BLANK: Record<SectionType, (id: string) => WebsiteSection> = {
  banner: (id) => ({ id, type: "banner", heading: "New banner" }),
  text: (id) => ({ id, type: "text", body: "New text." }),
  gallery: () => {
    throw new Error("A gallery needs at least one image.");
  },
  cta: (id) => ({ id, type: "cta", label: "Get in touch", href: "/" }),
};

function locate(doc: WebsiteDocument, sectionId: string) {
  for (const [p, page] of doc.pages.entries()) {
    const s = page.sections.findIndex((section) => section.id === sectionId);
    if (s >= 0) return { p, s };
  }
  return null;
}

/** A fresh section id that the document does not use yet. */
export function freshSectionId(doc: WebsiteDocument, type: SectionType) {
  const used = new Set(doc.pages.flatMap((p) => p.sections.map((s) => s.id)));
  let n = 1;
  while (used.has(`${type}-${n}`)) n++;
  return `${type}-${n}`;
}

const issue = (error: { issues: Array<{ message: string }> }) =>
  error.issues[0]?.message ?? "That change is not valid.";

export function applyEdit(doc: WebsiteDocument, edit: EditOp): EditResult {
  const next = structuredClone(doc);
  switch (edit.op) {
    case "move": {
      const at = locate(next, edit.sectionId);
      if (!at) return { ok: false, message: "That section does not exist." };
      const sections = next.pages[at.p]!.sections;
      const to = at.s + edit.by;
      if (to < 0 || to >= sections.length)
        return {
          ok: false,
          message:
            edit.by < 0
              ? "This section is already first."
              : "This section is already last.",
        };
      const [moved] = sections.splice(at.s, 1);
      sections.splice(to, 0, moved!);
      break;
    }
    case "update": {
      const at = locate(next, edit.sectionId);
      if (!at) return { ok: false, message: "That section does not exist." };
      const sections = next.pages[at.p]!.sections;
      const current = sections[at.s]!;
      // Empty optional fields are removed, so a cleared field is valid.
      const merged: Record<string, unknown> = { ...current, ...edit.patch };
      for (const [key, value] of Object.entries(merged))
        if (value === "" || value === undefined) delete merged[key];
      merged.id = current.id;
      merged.type = current.type;
      const parsed = WebsiteSectionSchema.safeParse(merged);
      if (!parsed.success) return { ok: false, message: issue(parsed.error) };
      sections[at.s] = parsed.data;
      break;
    }
    case "add": {
      const page = next.pages.find((p) => p.id === edit.pageId);
      if (!page) return { ok: false, message: "That page does not exist." };
      if (edit.type === "gallery")
        return { ok: false, message: "Add a gallery from the Images list." };
      const section = BLANK[edit.type](freshSectionId(next, edit.type));
      const after = edit.afterId
        ? page.sections.findIndex((s) => s.id === edit.afterId)
        : -1;
      page.sections.splice(
        after >= 0 ? after + 1 : page.sections.length,
        0,
        section,
      );
      break;
    }
    case "remove": {
      const at = locate(next, edit.sectionId);
      if (!at) return { ok: false, message: "That section does not exist." };
      next.pages[at.p]!.sections.splice(at.s, 1);
      break;
    }
    case "page-title": {
      const page = next.pages.find((p) => p.id === edit.pageId);
      if (!page) return { ok: false, message: "That page does not exist." };
      const title = edit.title.trim();
      if (title) page.title = title;
      else delete page.title;
      break;
    }
  }
  const parsed = WebsiteDocumentV1Schema.safeParse(next);
  if (!parsed.success) return { ok: false, message: issue(parsed.error) };
  return { ok: true, doc: parsed.data };
}

// Undo history. `present` is what the editor shows; undo and redo move
// whole documents between the stacks, so undoing restores the exact
// document that was there before, not an approximation of it.
export type History<T> = { past: T[]; present: T; future: T[] };

const LIMIT = 100;

export const startHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
});

export function record<T>(history: History<T>, next: T): History<T> {
  return {
    past: [...history.past, history.present].slice(-LIMIT),
    present: next,
    future: [],
  };
}

export function undo<T>(history: History<T>): History<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redo<T>(history: History<T>): History<T> {
  const [next, ...rest] = history.future;
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present].slice(-LIMIT),
    present: next,
    future: rest,
  };
}

/** Alt+↑ / Alt+↓ move the focused section; anything else is not an edit. */
export function keyToMove(key: {
  key: string;
  altKey: boolean;
}): -1 | 1 | null {
  if (!key.altKey) return null;
  if (key.key === "ArrowUp") return -1;
  if (key.key === "ArrowDown") return 1;
  return null;
}
