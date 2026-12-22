import { z } from "zod";

import { LocalAssetIdSchema } from "../studio-contracts/studio-contracts";
import type { WebsiteDocument } from "./website-document";

// WS-A2 (docs/technical/63): templates and identity of the Website Studio.
// A theme holds named colour and font tokens with a revision number. Pages
// never embed colours: a presentation document maps each page property to a
// token (inherited, follows the theme) or to its own value (local, survives
// theme changes). Pure model: no persistence and no rendering.

const TokenNameSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
const HexSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/, "Use a colour like #1a2b3c.");

export const ThemeV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().positive(),
    colors: z.record(TokenNameSchema, HexSchema),
    fonts: z.record(
      TokenNameSchema,
      z
        .object({
          family: z.string().trim().min(1).max(120),
          // Font file in the Assets, when the font is not a system font.
          asset: LocalAssetIdSchema.optional(),
        })
        .strict(),
    ),
  })
  .strict()
  .refine((theme) => Object.keys(theme.colors).length > 0, {
    message: "A theme needs at least one colour token.",
  });
export type Theme = z.infer<typeof ThemeV1Schema>;

// What a page property points at: a theme token, or a value of its own.
export const ColorRefSchema = z.union([
  z.object({ token: TokenNameSchema }).strict(),
  z.object({ value: HexSchema }).strict(),
]);
export type ColorRef = z.infer<typeof ColorRefSchema>;

const PropertySchema = z.enum(["background", "text", "accent", "button"]);
export type PresentationProperty = z.infer<typeof PropertySchema>;

// Fase 31: how a section enters the screen. Presentation, not data, so it
// lives here; readers that predate it see no motion and lose nothing.
export const MotionSchema = z.enum(["none", "fade", "rise", "reveal"]);
export type Motion = z.infer<typeof MotionSchema>;

export const PresentationV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    // Page id → property → reference.
    pages: z.record(
      z.string(),
      z.partialRecord(PropertySchema, ColorRefSchema),
    ),
    // Section id → entrance (optional, added on 21/12 for fase 31).
    motion: z.record(z.string(), MotionSchema).optional(),
  })
  .strict();
export type Presentation = z.infer<typeof PresentationV1Schema>;

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "c-$1")
    .slice(0, 32)
    .replace(/-+$/, "") || "color";

/**
 * Colour tokens from a Brand Profile palette (fase 10): one token per entry,
 * named after its role, then its name when two share a role.
 */
export function themeFromBrandPalette(
  palette: ReadonlyArray<{ name: string; hex: string; role: string }>,
  fonts: Theme["fonts"] = {},
): Theme {
  const colors: Record<string, string> = {};
  for (const entry of palette) {
    let token = slug(entry.role);
    if (token in colors) token = slug(`${entry.role}-${entry.name}`);
    let n = 2;
    const base = token;
    while (token in colors) token = `${base.slice(0, 29)}-${n++}`;
    colors[token] = entry.hex.toLowerCase();
  }
  return ThemeV1Schema.parse({ schemaVersion: 1, revision: 1, colors, fonts });
}

/** Ordered revisions of a theme; the last one is current. */
export type ThemeHistory = readonly Theme[];

/**
 * Changes token values and appends the result as a new revision. Unknown
 * tokens are refused, so a typo never adds a colour nobody uses.
 */
export function changeThemeColors(
  history: ThemeHistory,
  changes: Readonly<Record<string, string>>,
): Theme[] {
  const current = history.at(-1);
  if (!current) throw new Error("The theme has no revision yet.");
  for (const token of Object.keys(changes))
    if (!(token in current.colors))
      throw new Error(`Unknown colour token "${token}".`);
  const next = ThemeV1Schema.parse({
    ...structuredClone(current),
    revision: current.revision + 1,
    colors: {
      ...current.colors,
      ...Object.fromEntries(
        Object.entries(changes).map(([k, v]) => [k, v.toLowerCase()]),
      ),
    },
  });
  return [...history.map((t) => structuredClone(t)), next];
}

/**
 * Restores the previous revision by appending a copy of it with a new
 * revision number: history only grows, nothing is rewritten.
 */
export function restorePreviousTheme(history: ThemeHistory): Theme[] {
  if (history.length < 2) throw new Error("There is no previous revision.");
  const current = history.at(-1)!;
  const previous = history.at(-2)!;
  return [
    ...history.map((t) => structuredClone(t)),
    ThemeV1Schema.parse({
      ...structuredClone(previous),
      revision: current.revision + 1,
    }),
  ];
}

/** Sets a page property to its own value (it stops following the theme). */
export function setLocalColor(
  presentation: Presentation,
  pageId: string,
  property: PresentationProperty,
  hex: string,
): Presentation {
  const next = structuredClone(presentation);
  next.pages[pageId] = {
    ...next.pages[pageId],
    [property]: { value: hex.toLowerCase() },
  };
  return PresentationV1Schema.parse(next);
}

/** Points a page property back at a theme token (it follows the theme again). */
export function inheritColor(
  presentation: Presentation,
  pageId: string,
  property: PresentationProperty,
  token: string,
): Presentation {
  const next = structuredClone(presentation);
  next.pages[pageId] = { ...next.pages[pageId], [property]: { token } };
  return PresentationV1Schema.parse(next);
}

export type ResolvedColor = { hex: string; source: "inherited" | "local" };

/** Concrete colours of one page under a theme, marking where each comes from. */
export function resolvePageColors(
  presentation: Presentation,
  theme: Theme,
  pageId: string,
): Partial<Record<PresentationProperty, ResolvedColor>> {
  const refs = presentation.pages[pageId] ?? {};
  const out: Partial<Record<PresentationProperty, ResolvedColor>> = {};
  for (const [property, ref] of Object.entries(refs) as Array<
    [PresentationProperty, ColorRef]
  >) {
    if ("value" in ref) out[property] = { hex: ref.value, source: "local" };
    else {
      const hex = theme.colors[ref.token];
      if (!hex)
        throw new Error(
          `Page "${pageId}" uses token "${ref.token}", which the theme does not have.`,
        );
      out[property] = { hex, source: "inherited" };
    }
  }
  return out;
}

/**
 * Problems that would break a render: references to pages the website does
 * not have, or to tokens the theme does not define.
 */
export function presentationProblems(
  presentation: Presentation,
  theme: Theme,
  website: WebsiteDocument,
): string[] {
  const pages = new Set(website.pages.map((page) => page.id));
  const problems: string[] = [];
  for (const [pageId, refs] of Object.entries(presentation.pages)) {
    if (!pages.has(pageId)) problems.push(`Unknown page "${pageId}".`);
    for (const [property, ref] of Object.entries(refs ?? {}))
      if (ref && "token" in ref && !(ref.token in theme.colors))
        problems.push(
          `Page "${pageId}" ${property} uses unknown token "${ref.token}".`,
        );
  }
  return problems;
}
