import { describe, expect, it } from "vitest";

import {
  changeThemeColors,
  inheritColor,
  presentationProblems,
  PresentationV1Schema,
  resolvePageColors,
  restorePreviousTheme,
  setLocalColor,
  themeFromBrandPalette,
  ThemeV1Schema,
} from "./theme";
import { WebsiteDocumentV1Schema } from "./website-document";

const palette = [
  { name: "Cortiça", hex: "#A0703C", role: "Primary" },
  { name: "Areia", hex: "#F4EDE2", role: "Background" },
  { name: "Carvão", hex: "#1F1F1F", role: "Text" },
];

const website = WebsiteDocumentV1Schema.parse({
  schemaVersion: 1,
  pages: [
    { id: "home", path: "/", sections: [] },
    { id: "about", path: "/about", sections: [] },
  ],
});

const usesTheme = () => ({
  background: { token: "background" },
  text: { token: "text" },
  accent: { token: "primary" },
});

describe("WS-A2 theme and identity", () => {
  it("acceptance: a palette change reaches two pages, keeps a custom colour, and can be undone", () => {
    const history = [themeFromBrandPalette(palette)];
    let presentation = PresentationV1Schema.parse({
      schemaVersion: 1,
      pages: { home: usesTheme(), about: usesTheme() },
    });
    presentation = setLocalColor(presentation, "about", "accent", "#3366FF");

    const changed = changeThemeColors(history, {
      primary: "#2E7D32",
      background: "#FFFFFF",
    });
    const current = changed.at(-1)!;
    expect(current.revision).toBe(2);

    const home = resolvePageColors(presentation, current, "home");
    const about = resolvePageColors(presentation, current, "about");
    expect(home.accent).toEqual({ hex: "#2e7d32", source: "inherited" });
    expect(home.background).toEqual({ hex: "#ffffff", source: "inherited" });
    expect(about.background).toEqual({ hex: "#ffffff", source: "inherited" });
    expect(about.accent).toEqual({ hex: "#3366ff", source: "local" });

    const restored = restorePreviousTheme(changed);
    expect(restored.map((t) => t.revision)).toEqual([1, 2, 3]);
    expect(restored.at(-1)!.colors).toEqual(history[0]!.colors);
    expect(
      resolvePageColors(presentation, restored.at(-1)!, "home").accent,
    ).toEqual({ hex: "#a0703c", source: "inherited" });
    expect(
      resolvePageColors(presentation, restored.at(-1)!, "about").accent,
    ).toEqual({ hex: "#3366ff", source: "local" });
  });

  it("names tokens after roles, keeps two entries with the same role apart", () => {
    const theme = themeFromBrandPalette([
      ...palette,
      { name: "Verde musgo", hex: "#4B5D3A", role: "Primary" },
    ]);
    expect(Object.keys(theme.colors)).toEqual([
      "primary",
      "background",
      "text",
      "primary-verde-musgo",
    ]);
  });

  it("refuses unknown tokens, bad colours and an empty theme", () => {
    const history = [themeFromBrandPalette(palette)];
    expect(() => changeThemeColors(history, { primry: "#000000" })).toThrow(
      /Unknown colour token/,
    );
    expect(() => changeThemeColors(history, { primary: "red" })).toThrow();
    expect(() => restorePreviousTheme(history)).toThrow();
    expect(
      ThemeV1Schema.safeParse({
        schemaVersion: 1,
        revision: 1,
        colors: {},
        fonts: {},
      }).success,
    ).toBe(false);
  });

  it("can put a local colour back on the theme", () => {
    const theme = themeFromBrandPalette(palette);
    const local = setLocalColor(
      PresentationV1Schema.parse({ schemaVersion: 1, pages: {} }),
      "home",
      "button",
      "#000000",
    );
    const back = inheritColor(local, "home", "button", "primary");
    expect(resolvePageColors(back, theme, "home").button).toEqual({
      hex: "#a0703c",
      source: "inherited",
    });
    expect(local.pages.home!.button).toEqual({ value: "#000000" });
  });

  it("reports references to missing pages and tokens before a render", () => {
    const theme = themeFromBrandPalette(palette);
    const presentation = PresentationV1Schema.parse({
      schemaVersion: 1,
      pages: {
        home: { accent: { token: "highlight" } },
        contact: { text: { token: "text" } },
      },
    });
    expect(presentationProblems(presentation, theme, website)).toEqual([
      'Page "home" accent uses unknown token "highlight".',
      'Unknown page "contact".',
    ]);
    expect(() => resolvePageColors(presentation, theme, "home")).toThrow(
      /does not have/,
    );
  });

  it("never modifies the history or presentation it is given", () => {
    const history = [themeFromBrandPalette(palette)];
    const before = structuredClone(history);
    changeThemeColors(history, { primary: "#000000" });
    expect(history).toEqual(before);
  });
});
