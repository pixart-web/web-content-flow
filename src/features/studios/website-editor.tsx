"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  applyEdit,
  type EditOp,
  type History,
  keyToMove,
  record,
  redo,
  type SectionType,
  startHistory,
  undo,
} from "@/domain/website-studio/editor";
import { renderPage } from "@/domain/website-studio/render";
import {
  inheritColor,
  type Motion,
  type Presentation,
  type PresentationProperty,
  setLocalColor,
  type Theme,
} from "@/domain/website-studio/theme";
import type {
  WebsiteDocument,
  WebsiteSection,
} from "@/domain/website-studio/website-document";
import { saveSiteAction } from "@/features/studios/website-editor-actions";

import { field, primaryButton, secondaryButton } from "./studio-ui";

type State = { doc: WebsiteDocument; presentation: Presentation };

export const PREVIEW_WIDTHS = [360, 768, 1440] as const;
const MOTIONS: Motion[] = ["none", "fade", "rise", "reveal"];
const PROPERTIES: PresentationProperty[] = [
  "background",
  "text",
  "accent",
  "button",
];
const DEFAULT_TOKEN: Record<PresentationProperty, string> = {
  background: "background",
  text: "text",
  accent: "accent",
  button: "primary",
};

export type EditorProps = {
  projectId: string;
  siteName: string;
  theme: Theme;
  website: { id: string; revision: number; body: WebsiteDocument };
  presentation: { id: string; revision: number; body: Presentation };
  images: Array<{ id: string; name: string; url: string }>;
};

function sectionLabel(section: WebsiteSection) {
  const text =
    section.type === "banner"
      ? section.heading
      : section.type === "text"
        ? (section.heading ?? section.body)
        : section.type === "cta"
          ? section.label
          : `${section.images.length} images`;
  const short = (text ?? "").replace(/\s+/g, " ").slice(0, 48);
  return `${section.type[0]!.toUpperCase()}${section.type.slice(1)}${short ? `: ${short}` : ""}`;
}

export function WebsiteEditor(props: EditorProps) {
  const [history, setHistory] = useState<History<State>>(() =>
    startHistory({
      doc: props.website.body,
      presentation: props.presentation.body,
    }),
  );
  const [saved, setSaved] = useState<State>(history.present);
  const [bases, setBases] = useState({
    website: props.website.revision,
    presentation: props.presentation.revision,
  });
  const [pageId, setPageId] = useState(props.website.body.pages[0]?.id ?? "");
  const [sectionId, setSectionId] = useState<string | null>(
    props.website.body.pages[0]?.sections[0]?.id ?? null,
  );
  const [width, setWidth] = useState<(typeof PREVIEW_WIDTHS)[number]>(1440);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const typing = useRef<string | null>(null);
  const sectionButtons = useRef(new Map<string, HTMLButtonElement>());

  const { doc, presentation } = history.present;
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0]!;
  const section = page.sections.find((s) => s.id === sectionId) ?? null;
  const dirty = history.present !== saved;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Typing in one field is one undo step, not one per key.
  const commit = (next: State, typingKey: string | null = null) => {
    setHistory((h) =>
      typingKey && typing.current === typingKey
        ? { ...h, present: next, future: [] }
        : record(h, next),
    );
    typing.current = typingKey;
  };

  const edit = (op: EditOp, typingKey: string | null = null) => {
    const result = applyEdit(doc, op);
    if (!result.ok) {
      setStatus(result.message);
      return false;
    }
    commit({ doc: result.doc, presentation }, typingKey);
    return true;
  };

  const move = (id: string, by: -1 | 1) => {
    if (edit({ op: "move", sectionId: id, by })) {
      setStatus(`Moved ${by < 0 ? "up" : "down"}.`);
      // Keep focus on the moved section so the next key press moves it again.
      requestAnimationFrame(() => sectionButtons.current.get(id)?.focus());
    }
  };

  const doUndo = () => {
    typing.current = null;
    setHistory((h) => undo(h));
    setStatus("Undone.");
  };
  const doRedo = () => {
    typing.current = null;
    setHistory((h) => redo(h));
    setStatus("Redone.");
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z")
        return;
      const target = event.target as HTMLElement | null;
      // Inside a text field the browser's own undo applies.
      if (target?.closest("input, textarea, select")) return;
      event.preventDefault();
      if (event.shiftKey) doRedo();
      else doUndo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const save = async () => {
    setSaving(true);
    setStatus("Saving…");
    const result = await saveSiteAction(props.projectId, {
      website: { id: props.website.id, baseRevision: bases.website, body: doc },
      presentation: {
        id: props.presentation.id,
        baseRevision: bases.presentation,
        body: presentation,
      },
    });
    setSaving(false);
    if (!result.ok) {
      setStatus(result.message);
      return;
    }
    setBases({
      website: result.websiteRevision,
      presentation: result.presentationRevision,
    });
    setSaved(history.present);
    setStatus(`Saved as revision ${result.websiteRevision}.`);
  };

  const html = useMemo(
    () =>
      renderPage({
        doc,
        pageId: page.id,
        theme: props.theme,
        presentation,
        siteName: props.siteName,
        assetUrl: (id) =>
          props.images.find((image) => image.id === id)?.url ??
          `/app/media/assets/${encodeURIComponent(id)}`,
        routeHref: (path) => `#${path}`,
      }),
    [doc, page.id, presentation, props.theme, props.siteName, props.images],
  );

  // The preview is laid out at its real width and scaled down to fit.
  const frameBox = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const box = frameBox.current;
    if (!box) return;
    const observer = new ResizeObserver(([entry]) =>
      setScale(Math.min(1, (entry?.contentRect.width ?? width) / width)),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [width]);

  const motion = (id: string): Motion => presentation.motion?.[id] ?? "none";
  const setMotion = (id: string, value: Motion) =>
    commit({
      doc,
      presentation: {
        ...presentation,
        motion: { ...presentation.motion, [id]: value },
      },
    });

  const colorRef = (property: PresentationProperty) =>
    presentation.pages[page.id]?.[property];
  const themeColor = (property: PresentationProperty) =>
    props.theme.colors[DEFAULT_TOKEN[property]] ??
    Object.values(props.theme.colors)[0]!;

  const update = (patch: Record<string, unknown>, key: string) =>
    section && edit({ op: "update", sectionId: section.id, patch }, key);

  return (
    <div className="mt-6 grid gap-6 xl:grid-cols-[22rem_1fr]">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            className={secondaryButton}
            disabled={!history.past.length}
            onClick={doUndo}
            type="button"
          >
            Undo
          </button>
          <button
            className={secondaryButton}
            disabled={!history.future.length}
            onClick={doRedo}
            type="button"
          >
            Redo
          </button>
          <button
            className={primaryButton}
            disabled={!dirty || saving}
            onClick={save}
            type="button"
          >
            {dirty ? "Save" : "Saved"}
          </button>
        </div>
        <p
          aria-live="polite"
          className="text-secondary min-h-5 text-sm"
          role="status"
        >
          {status}
        </p>

        <label className="block text-sm font-semibold">
          Page
          <select
            className={field}
            onChange={(event) => {
              const next = doc.pages.find((p) => p.id === event.target.value);
              setPageId(event.target.value);
              setSectionId(next?.sections[0]?.id ?? null);
            }}
            value={page.id}
          >
            {doc.pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title ?? p.path} ({p.path})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          Page title
          <input
            className={field}
            maxLength={160}
            onChange={(event) =>
              edit(
                {
                  op: "page-title",
                  pageId: page.id,
                  title: event.target.value,
                },
                `title:${page.id}`,
              )
            }
            value={page.title ?? ""}
          />
        </label>

        <section aria-labelledby="sections-heading">
          <h2 className="text-sm font-semibold" id="sections-heading">
            Sections
          </h2>
          <p className="text-secondary text-xs" id="sections-help">
            Select a section, then Alt+↑ or Alt+↓ to move it.
          </p>
          <ol className="mt-2 space-y-1">
            {page.sections.map((s, index) => (
              <li className="flex items-center gap-1" key={s.id}>
                <button
                  aria-describedby="sections-help"
                  aria-pressed={s.id === section?.id}
                  className={`rounded-control min-h-11 flex-1 border px-3 text-left text-sm ${s.id === section?.id ? "border-action-primary bg-surface-subtle font-semibold" : "border-default"}`}
                  onClick={() => setSectionId(s.id)}
                  onKeyDown={(event) => {
                    const by = keyToMove(event);
                    if (by === null) return;
                    event.preventDefault();
                    setSectionId(s.id);
                    move(s.id, by);
                  }}
                  ref={(node) => {
                    if (node) sectionButtons.current.set(s.id, node);
                    else sectionButtons.current.delete(s.id);
                  }}
                  type="button"
                >
                  {sectionLabel(s)}
                </button>
                <button
                  aria-label={`Move ${sectionLabel(s)} up`}
                  className={secondaryButton}
                  disabled={index === 0}
                  onClick={() => move(s.id, -1)}
                  type="button"
                >
                  ↑
                </button>
                <button
                  aria-label={`Move ${sectionLabel(s)} down`}
                  className={secondaryButton}
                  disabled={index === page.sections.length - 1}
                  onClick={() => move(s.id, 1)}
                  type="button"
                >
                  ↓
                </button>
              </li>
            ))}
          </ol>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const type = new FormData(event.currentTarget).get(
                "type",
              ) as SectionType;
              const before = new Set(page.sections.map((s) => s.id));
              const result = applyEdit(doc, {
                op: "add",
                pageId: page.id,
                type,
                ...(section ? { afterId: section.id } : {}),
              });
              if (!result.ok) return setStatus(result.message);
              commit({ doc: result.doc, presentation });
              const added = result.doc.pages
                .find((p) => p.id === page.id)
                ?.sections.find((s) => !before.has(s.id));
              if (added) setSectionId(added.id);
              setStatus("Section added.");
            }}
          >
            <label className="sr-only" htmlFor="add-type">
              Section type
            </label>
            <select className={field} id="add-type" name="type">
              <option value="text">Text</option>
              <option value="banner">Banner</option>
              <option value="cta">Button</option>
            </select>
            <button className={`${secondaryButton} mt-1`} type="submit">
              Add
            </button>
          </form>
        </section>

        {section ? (
          <section
            aria-labelledby="section-heading"
            className="border-default rounded-card space-y-3 border p-3"
          >
            <h2 className="text-sm font-semibold" id="section-heading">
              {sectionLabel(section)}
            </h2>
            {section.type === "banner" ? (
              <>
                <label className="block text-sm font-semibold">
                  Heading
                  <input
                    className={field}
                    maxLength={160}
                    onChange={(e) =>
                      update(
                        { heading: e.target.value },
                        `${section.id}:heading`,
                      )
                    }
                    value={section.heading ?? ""}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Subheading
                  <textarea
                    className={field}
                    maxLength={300}
                    onChange={(e) =>
                      update(
                        { subheading: e.target.value },
                        `${section.id}:subheading`,
                      )
                    }
                    rows={2}
                    value={section.subheading ?? ""}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Image
                  <select
                    className={field}
                    onChange={(e) => update({ image: e.target.value }, "")}
                    value={section.image ?? ""}
                  >
                    <option value="">No image</option>
                    {props.images.map((image) => (
                      <option key={image.id} value={image.id}>
                        {image.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : null}
            {section.type === "text" ? (
              <>
                <label className="block text-sm font-semibold">
                  Heading
                  <input
                    className={field}
                    maxLength={160}
                    onChange={(e) =>
                      update(
                        { heading: e.target.value },
                        `${section.id}:heading`,
                      )
                    }
                    value={section.heading ?? ""}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Text
                  <textarea
                    aria-describedby="text-help"
                    className={field}
                    maxLength={20_000}
                    onChange={(e) =>
                      update({ body: e.target.value }, `${section.id}:body`)
                    }
                    rows={6}
                    value={section.body}
                  />
                </label>
                <p className="text-secondary text-xs" id="text-help">
                  A blank line starts a paragraph. Links: [label](/page).
                </p>
              </>
            ) : null}
            {section.type === "cta" ? (
              <>
                <label className="block text-sm font-semibold">
                  Button text
                  <input
                    className={field}
                    maxLength={80}
                    onChange={(e) =>
                      update({ label: e.target.value }, `${section.id}:label`)
                    }
                    value={section.label}
                  />
                </label>
                <label className="block text-sm font-semibold">
                  Goes to
                  <select
                    className={field}
                    onChange={(e) => update({ href: e.target.value }, "")}
                    value={section.href}
                  >
                    {doc.pages.map((p) => (
                      <option key={p.id} value={p.path}>
                        {p.title ?? p.path} ({p.path})
                      </option>
                    ))}
                    {doc.pages.some((p) => p.path === section.href) ? null : (
                      <option value={section.href}>{section.href}</option>
                    )}
                  </select>
                </label>
              </>
            ) : null}
            {section.type === "gallery" ? (
              <p className="text-secondary text-sm">
                {section.images.length} images.
              </p>
            ) : null}
            <label className="block text-sm font-semibold">
              Entrance
              <select
                className={field}
                onChange={(e) =>
                  setMotion(section.id, e.target.value as Motion)
                }
                value={motion(section.id)}
              >
                {MOTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m === "none" ? "None" : m[0]!.toUpperCase() + m.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <button
              className={secondaryButton}
              onClick={() => {
                const index = page.sections.findIndex(
                  (s) => s.id === section.id,
                );
                if (edit({ op: "remove", sectionId: section.id })) {
                  setSectionId(
                    page.sections[index + 1]?.id ??
                      page.sections[index - 1]?.id ??
                      null,
                  );
                  setStatus("Section removed. Undo brings it back.");
                }
              }}
              type="button"
            >
              Remove section
            </button>
          </section>
        ) : null}

        <fieldset className="border-default rounded-card space-y-2 border p-3">
          <legend className="px-1 text-sm font-semibold">Page colours</legend>
          {PROPERTIES.map((property) => {
            const ref = colorRef(property);
            const local = ref && "value" in ref ? ref.value : null;
            return (
              <div className="flex items-center gap-2 text-sm" key={property}>
                <span className="w-24 capitalize">{property}</span>
                <label className="flex items-center gap-1">
                  <input
                    checked={!local}
                    name={`color-${property}`}
                    onChange={() =>
                      commit({
                        doc,
                        presentation: inheritColor(
                          presentation,
                          page.id,
                          property,
                          DEFAULT_TOKEN[property] in props.theme.colors
                            ? DEFAULT_TOKEN[property]
                            : Object.keys(props.theme.colors)[0]!,
                        ),
                      })
                    }
                    type="radio"
                  />
                  Brand
                </label>
                <label className="flex items-center gap-1">
                  <input
                    checked={!!local}
                    name={`color-${property}`}
                    onChange={() =>
                      commit({
                        doc,
                        presentation: setLocalColor(
                          presentation,
                          page.id,
                          property,
                          themeColor(property),
                        ),
                      })
                    }
                    type="radio"
                  />
                  Custom
                </label>
                <input
                  aria-label={`Custom ${property} colour`}
                  disabled={!local}
                  onChange={(e) =>
                    commit(
                      {
                        doc,
                        presentation: setLocalColor(
                          presentation,
                          page.id,
                          property,
                          e.target.value,
                        ),
                      },
                      `color:${page.id}:${property}`,
                    )
                  }
                  type="color"
                  value={local ?? themeColor(property)}
                />
              </div>
            );
          })}
          <p className="text-secondary text-xs">
            Brand colours follow the brand kit. A colour that would be hard to
            read is replaced in the page.
          </p>
        </fieldset>
      </div>

      <section
        aria-labelledby="preview-heading"
        className="min-w-0 self-start xl:sticky xl:top-4"
      >
        <div className="flex flex-wrap items-center gap-3">
          <h2
            className="font-display text-xl font-semibold"
            id="preview-heading"
          >
            Preview
          </h2>
          <div
            aria-label="Preview width"
            className="flex gap-1"
            role="radiogroup"
          >
            {PREVIEW_WIDTHS.map((w) => (
              <button
                aria-checked={w === width}
                className={`rounded-control min-h-11 border px-3 text-sm ${w === width ? "border-action-primary font-semibold" : "border-default"}`}
                key={w}
                onClick={() => setWidth(w)}
                role="radio"
                type="button"
              >
                {w} px
              </button>
            ))}
          </div>
        </div>
        <div
          className="border-default rounded-card mt-3 overflow-hidden border"
          ref={frameBox}
        >
          <div style={{ height: 760 * scale, width: width * scale }}>
            <iframe
              className="block origin-top-left bg-white"
              data-width={width}
              sandbox="allow-same-origin"
              srcDoc={html}
              style={{
                border: 0,
                height: 760,
                transform: `scale(${scale})`,
                width,
              }}
              title={`Preview of ${page.title ?? page.path} at ${width} px`}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
