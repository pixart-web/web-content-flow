import { describe, expect, it } from "vitest";

import { contrast, pageColors, renderPage } from "./render";
import type { Presentation, Theme } from "./theme";
import { WebsiteDocumentV1Schema } from "./website-document";

const theme: Theme = {
  schemaVersion: 1,
  revision: 1,
  colors: {
    primary: "#1d4ed8",
    accent: "#f59e0b",
    background: "#ffffff",
    text: "#111111",
  },
  fonts: { heading: { family: "Playfair Display" }, body: { family: "Inter" } },
};

const doc = WebsiteDocumentV1Schema.parse({
  schemaVersion: 1,
  pages: [
    {
      id: "home",
      path: "/",
      title: "Home",
      sections: [
        { id: "hero", type: "banner", heading: "Pão <quente> & bom" },
        {
          id: "intro",
          type: "text",
          body: "See [the menu](/menu).\n\nOr [this](javascript:alert(1)) and [our map](https://example.com/map).",
        },
        { id: "go", type: "cta", label: "Visit", href: "/menu" },
      ],
    },
    { id: "menu", path: "/menu", title: "Menu", sections: [] },
  ],
});

const presentation: Presentation = {
  schemaVersion: 1,
  pages: {},
  motion: { hero: "rise", intro: "fade", go: "none" },
};

const render = (p: Presentation = presentation, pageId = "home") =>
  renderPage({
    doc,
    pageId,
    theme,
    presentation: p,
    siteName: "Padaria",
    assetUrl: (id) => `/a/${id}`,
    routeHref: (path) => `/site${path === "/" ? "" : path}`,
  });

describe("website renderer", () => {
  it("escapes text and keeps only safe links", () => {
    const html = render();
    expect(html).toContain("Pão &lt;quente&gt; &amp; bom");
    expect(html).not.toContain("<quente>");
    expect(html).toContain('<a href="/site/menu">the menu</a>');
    expect(html).toContain('<a href="https://example.com/map">our map</a>');
    expect(html).not.toMatch(/href="javascript:/);
    expect(html).not.toMatch(/<script/i);
  });

  it("gives the page one h1, a skip link and a labelled site menu", () => {
    const html = render();
    expect(html.match(/<h1>/g)).toHaveLength(1);
    expect(html).toContain('<a class="skip" href="#main">Skip to content</a>');
    expect(html).toContain('<nav aria-label="Site">');
    expect(html).toContain('aria-current="page">Home</a>');
    // A page without a banner gets its title as the h1.
    expect(render(presentation, "menu")).toContain("<h1>Menu</h1>");
  });

  it("animates only under no-preference, so reduced motion turns it off", () => {
    const html = render();
    expect(html).toContain('id="hero" class="s s-banner" data-motion="rise"');
    expect(html).toContain('id="intro" class="s s-text" data-motion="fade"');
    expect(html).not.toContain('id="go" class="s s-cta" data-motion');
    const css = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    const gated = css.slice(
      css.indexOf("@media (prefers-reduced-motion:no-preference)"),
    );
    // Every rule that starts an animation is inside the media query.
    expect(css.indexOf("animation:")).toBeGreaterThan(
      css.indexOf("@media (prefers-reduced-motion:no-preference)"),
    );
    expect(gated).toContain("[data-motion=rise]{animation:wcf-rise");
    expect(css).toContain(":focus-visible{outline:3px solid");
  });

  it("follows the theme, keeps a local colour, and repairs poor contrast", () => {
    expect(pageColors(theme, presentation, "home")).toMatchObject({
      background: "#ffffff",
      text: "#111111",
      button: "#1d4ed8",
      buttonText: "#ffffff",
    });
    // The amber accent fails 4.5:1 on white, so links use the text colour.
    expect(contrast("#f59e0b", "#ffffff")).toBeLessThan(4.5);
    expect(pageColors(theme, presentation, "home").accent).toBe("#111111");
    const dark: Presentation = {
      ...presentation,
      pages: { home: { background: { value: "#0f172a" } } },
    };
    const colors = pageColors(theme, dark, "home");
    expect(colors.background).toBe("#0f172a");
    expect(contrast(colors.text, colors.background)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrast(colors.accent, colors.background)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it("keeps a font name from breaking out of the CSS", () => {
    const html = renderPage({
      doc,
      pageId: "home",
      theme: {
        ...theme,
        fonts: { heading: { family: "X';}</style><script>" } },
      },
      presentation,
      assetUrl: () => null,
      routeHref: (p) => p,
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("'Xstylescript', ");
  });
});
