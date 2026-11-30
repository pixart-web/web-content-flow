// Global search helpers: query normalisation, snippets and JSON text.

export function normalizeQuery(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, 120)
    : "";
}

/** A LIKE pattern that matches the query literally (%, _ and \ escaped). */
export function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
}

function fold(text: string) {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase();
}

/** Visible text in a content snapshot, without ids and technical fields. */
export function snapshotText(value: unknown, key = ""): string {
  if (
    [
      "id",
      "schemaVersion",
      "provenance",
      "pageKey",
      "contentType",
      "pageType",
    ].includes(key)
  )
    return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value.map((entry) => snapshotText(entry)).join(" ");
  if (value && typeof value === "object")
    return Object.entries(value)
      .map(([childKey, child]) => snapshotText(child, childKey))
      .join(" ");
  return "";
}

/** ~160 characters around the first match, accents ignored. */
export function snippet(text: string, query: string, radius = 70): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const index = fold(clean).indexOf(fold(query));
  if (index === -1) return clean.slice(0, radius * 2);
  const start = Math.max(0, index - radius);
  const end = Math.min(clean.length, index + query.length + radius);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end)}${end < clean.length ? "…" : ""}`;
}

export function matches(text: string, query: string): boolean {
  return fold(text).includes(fold(query));
}
