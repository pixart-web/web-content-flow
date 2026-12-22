import { RoutePathSchema, type WebsiteDocument } from "./website-document";
import {
  type Motion,
  type Presentation,
  type PresentationProperty,
  resolvePageColors,
  type Theme,
} from "./theme";

// WS-A3 and fase 31 (docs/technical/63): one renderer for the editor's
// preview, the saved preview and, later, the WS-A4 export. Output is a
// self-contained HTML page: text is escaped, links are checked, colours
// and fonts come from WS-A2, and no script or external file is used.
// Motion is pure CSS and switched off under prefers-reduced-motion; every
// link is reachable by keyboard and shows a visible focus ring.

export type RenderInput = {
  doc: WebsiteDocument;
  pageId: string;
  theme: Theme;
  presentation: Presentation;
  siteName?: string;
  /** URL of an asset by its local id, or null when it cannot be shown. */
  assetUrl: (localId: string) => string | null;
  /** Where an internal route points from this render (preview or export). */
  routeHref: (path: string) => string;
};

const escapeHtml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

// A font family name inside CSS: letters, digits, spaces and hyphens only.
const cssFamily = (name: string | undefined) =>
  name ? `'${name.replace(/[^\p{L}\p{N} -]/gu, "").trim()}', ` : "";

function pick(theme: Theme, names: string[], fallback: string) {
  for (const name of names) if (theme.colors[name]) return theme.colors[name];
  return fallback;
}

// WCAG relative luminance and contrast ratio.
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const readableOn = (background: string) =>
  contrast("#ffffff", background) >= contrast("#111111", background)
    ? "#ffffff"
    : "#111111";

/** The page's colours, made readable: a colour that fails 4.5:1 is replaced. */
export function pageColors(
  theme: Theme,
  presentation: Presentation,
  pageId: string,
) {
  const resolved = resolvePageColors(presentation, theme, pageId);
  const get = (property: PresentationProperty, fallback: string) =>
    resolved[property]?.hex ?? fallback;
  const background = get(
    "background",
    pick(theme, ["background", "surface", "neutral", "light"], "#ffffff"),
  );
  let text = get("text", pick(theme, ["text", "ink", "dark"], "#111827"));
  if (contrast(text, background) < 4.5) text = readableOn(background);
  let accent = get(
    "accent",
    pick(theme, ["accent", "secondary", "primary"], text),
  );
  if (contrast(accent, background) < 4.5) accent = text;
  const button = get(
    "button",
    pick(theme, ["primary", "accent"], Object.values(theme.colors)[0]!),
  );
  return { background, text, accent, button, buttonText: readableOn(button) };
}

// Body text: paragraphs split on blank lines, and [label](target) links
// whose target is an internal route or an https URL. Anything else stays
// plain text.
function inline(text: string, routeHref: RenderInput["routeHref"]) {
  const out: string[] = [];
  const pattern = /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    out.push(escapeHtml(text.slice(last, match.index)));
    const [whole, label, target] = match;
    const href = linkTarget(target!, routeHref);
    out.push(
      href
        ? `<a href="${escapeHtml(href)}">${escapeHtml(label!)}</a>`
        : escapeHtml(whole),
    );
    last = match.index + whole.length;
  }
  out.push(escapeHtml(text.slice(last)));
  return out.join("");
}

function linkTarget(target: string, routeHref: RenderInput["routeHref"]) {
  if (RoutePathSchema.safeParse(target).success) return routeHref(target);
  try {
    const url = new URL(target);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

const paragraphs = (body: string, routeHref: RenderInput["routeHref"]) =>
  body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${inline(p, routeHref).replaceAll("\n", "<br>")}</p>`)
    .join("");

const motionAttr = (motion: Motion | undefined) =>
  motion && motion !== "none" ? ` data-motion="${motion}"` : "";

export function renderPage(input: RenderInput): string {
  const { doc, theme, presentation, routeHref } = input;
  const page = doc.pages.find((p) => p.id === input.pageId);
  if (!page) throw new Error(`Page "${input.pageId}" does not exist.`);
  const colors = pageColors(theme, presentation, page.id);
  const motion = presentation.motion ?? {};
  const heading = cssFamily(theme.fonts.heading?.family);
  const body = cssFamily(theme.fonts.body?.family);
  const siteName = input.siteName?.trim() || doc.pages[0]?.title || "Website";

  const hasBanner = page.sections[0]?.type === "banner";
  let firstHeading = !hasBanner;
  const sections = page.sections
    .map((section) => {
      const attrs = `id="${escapeHtml(section.id)}" class="s s-${section.type}"${motionAttr(motion[section.id])}`;
      switch (section.type) {
        case "banner": {
          const tag = firstHeading ? "h2" : "h1";
          firstHeading = true;
          const src = section.image ? input.assetUrl(section.image) : null;
          return `<section ${attrs}><div class="wrap">${src ? `<img src="${escapeHtml(src)}" alt="">` : ""}${section.heading ? `<${tag}>${escapeHtml(section.heading)}</${tag}>` : ""}${section.subheading ? `<p class="lead">${escapeHtml(section.subheading)}</p>` : ""}</div></section>`;
        }
        case "text":
          return `<section ${attrs}><div class="wrap">${section.heading ? `<h2>${escapeHtml(section.heading)}</h2>` : ""}${paragraphs(section.body, routeHref)}</div></section>`;
        case "gallery": {
          const items = section.images
            .map((id) => input.assetUrl(id))
            .filter((src): src is string => !!src)
            .map((src) => `<li><img src="${escapeHtml(src)}" alt=""></li>`)
            .join("");
          return `<section ${attrs}><div class="wrap"><ul class="grid">${items}</ul></div></section>`;
        }
        case "cta": {
          const href = linkTarget(section.href, routeHref) ?? "#";
          return `<section ${attrs}><div class="wrap"><a class="button" href="${escapeHtml(href)}">${escapeHtml(section.label)}</a></div></section>`;
        }
      }
    })
    .join("\n");

  const nav = doc.pages
    .map(
      (p) =>
        `<li><a href="${escapeHtml(routeHref(p.path))}"${p.id === page.id ? ' aria-current="page"' : ""}>${escapeHtml(p.title ?? p.path)}</a></li>`,
    )
    .join("");

  const css = `
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:${colors.background};color:${colors.text};font:1rem/1.6 ${body}system-ui,'DejaVu Sans',sans-serif;overflow-wrap:anywhere}
h1,h2{font-family:${heading}${body}system-ui,'DejaVu Sans',sans-serif;line-height:1.15;margin:0 0 .5em}
h1{font-size:clamp(2rem,6vw,3.75rem)}
h2{font-size:clamp(1.5rem,4vw,2.25rem);color:${colors.accent}}
.wrap{max-width:68rem;margin:0 auto;padding:clamp(1.25rem,4vw,3rem)}
img{display:block;max-width:100%;height:auto;border-radius:.5rem}
a{color:${colors.accent};text-underline-offset:.2em}
.skip{position:absolute;left:1rem;top:-4rem;background:${colors.background};color:${colors.text};padding:.75rem 1rem;z-index:2}
.skip:focus{top:1rem}
:focus-visible{outline:3px solid ${colors.accent};outline-offset:3px}
.site{border-bottom:1px solid color-mix(in srgb,${colors.text} 15%,transparent)}
.site .wrap{display:flex;flex-wrap:wrap;gap:.5rem 1.5rem;align-items:center;padding-block:1rem}
.brand{font-weight:700;margin-right:auto}
nav ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;list-style:none;margin:0;padding:0}
nav a{display:inline-block;padding:.5rem 0;color:${colors.text}}
nav a[aria-current=page]{font-weight:700;color:${colors.accent}}
main .wrap{padding-block:clamp(.75rem,2.5vw,2rem)}
.lead{font-size:clamp(1.1rem,2.5vw,1.35rem);max-width:40rem}
.s-banner img{width:100%;margin-bottom:1.5rem}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr));gap:1rem;list-style:none;margin:0;padding:0}
.button{display:inline-block;min-height:2.75rem;padding:.75rem 1.5rem;border-radius:.5rem;background:${colors.button};color:${colors.buttonText};font-weight:700;text-decoration:none}
.button:focus-visible{outline-color:${colors.text}}
@keyframes wcf-fade{from{opacity:0}to{opacity:1}}
@keyframes wcf-rise{from{opacity:0;transform:translateY(1.5rem)}to{opacity:1;transform:none}}
@keyframes wcf-reveal{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:no-preference){
[data-motion=fade]{animation:wcf-fade .8s ease-out both}
[data-motion=rise]{animation:wcf-rise .8s cubic-bezier(.2,.7,.2,1) both}
[data-motion=reveal]{animation:wcf-reveal .9s cubic-bezier(.6,0,.2,1) both}
@supports (animation-timeline:view()){[data-motion]{animation-timeline:view();animation-range:entry 0% entry 70%}}
}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.title ?? siteName)}</title>
<style>${css}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site"><div class="wrap"><span class="brand">${escapeHtml(siteName)}</span><nav aria-label="Site"><ul>${nav}</ul></nav></div></header>
<main id="main" tabindex="-1">
${hasBanner ? "" : `<div class="wrap"><h1>${escapeHtml(page.title ?? siteName)}</h1></div>`}
${sections}
</main>
</body>
</html>`;
}
