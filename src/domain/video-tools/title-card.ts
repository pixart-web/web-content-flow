import type { BrandKit } from "@/domain/graphic/composition";

// An animated title card rendered by HyperFrames (Apache-2.0): plain HTML and
// CSS keyframes, so the render needs no script from a CDN and runs offline.

export const TITLE_CARD_FORMATS = {
  square: { width: 1080, height: 1080, resolution: "square" },
  vertical: { width: 1080, height: 1920, resolution: "portrait" },
  landscape: { width: 1920, height: 1080, resolution: "landscape" },
} as const;

export type TitleCardFormat = keyof typeof TITLE_CARD_FORMATS;

export type TitleCardInput = Readonly<{
  title: string;
  subtitle?: string;
  format: TitleCardFormat;
  seconds: number;
}>;

export const TITLE_CARD_LIMITS = {
  title: 80,
  subtitle: 120,
  minSeconds: 2,
  maxSeconds: 15,
} as const;

export function titleCardIssues(input: TitleCardInput): string[] {
  const issues: string[] = [];
  if (!input.title.trim()) issues.push("Write a title.");
  if (input.title.length > TITLE_CARD_LIMITS.title)
    issues.push(
      `The title is longer than ${TITLE_CARD_LIMITS.title} characters.`,
    );
  if ((input.subtitle ?? "").length > TITLE_CARD_LIMITS.subtitle)
    issues.push(
      `The subtitle is longer than ${TITLE_CARD_LIMITS.subtitle} characters.`,
    );
  if (!(input.format in TITLE_CARD_FORMATS)) issues.push("Pick a format.");
  if (
    !Number.isFinite(input.seconds) ||
    input.seconds < TITLE_CARD_LIMITS.minSeconds ||
    input.seconds > TITLE_CARD_LIMITS.maxSeconds
  )
    issues.push(
      `The duration must be ${TITLE_CARD_LIMITS.minSeconds} to ${TITLE_CARD_LIMITS.maxSeconds} seconds.`,
    );
  return issues;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

// Only a font name and the generic family reach the CSS, never raw text.
const fontStack = (font: BrandKit["headingFont"]) => {
  const name = font.name.replace(/[^\w\s-]/g, "").trim();
  const generic =
    font.role === "serif"
      ? "Georgia, 'DejaVu Serif', serif"
      : font.role === "mono"
        ? "Menlo, 'DejaVu Sans Mono', monospace"
        : "Helvetica, Arial, 'DejaVu Sans', sans-serif";
  return name ? `'${name}', ${generic}` : generic;
};

const hex = (value: string, fallback: string) =>
  /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;

export function titleCardHtml(kit: BrandKit, input: TitleCardInput) {
  const { width, height, resolution } = TITLE_CARD_FORMATS[input.format];
  const seconds = Math.round(input.seconds * 10) / 10;
  const short = Math.min(width, height);
  const titleSize = Math.round(short * (input.title.length > 40 ? 0.075 : 0.1));
  const subtitleSize = Math.round(short * 0.042);
  const background = hex(kit.primary, "#1D4ED8");
  const ink = hex(kit.surface, "#FFFFFF");
  // A rule in the background colour would vanish: use the text colour then.
  const accent =
    hex(kit.accent, ink).toLowerCase() === background.toLowerCase()
      ? ink
      : hex(kit.accent, ink);
  const subtitle = input.subtitle?.trim()
    ? `<p id="subtitle">${escapeHtml(input.subtitle.trim())}</p>`
    : "";
  // The title rises in over 0.9 s, the rule grows, the subtitle follows, and
  // everything fades out in the last 0.6 s.
  const out = Math.max(seconds - 0.6, 1.4).toFixed(2);
  return `<!doctype html>
<html lang="pt" data-resolution="${resolution}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${width}, height=${height}" />
<style>
html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${background}}
#root{width:100%;height:100%;position:relative}
#stack{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(short * 0.03)}px;padding:${Math.round(short * 0.08)}px;box-sizing:border-box;text-align:center}
#title{margin:0;color:${ink};font-family:${fontStack(kit.headingFont)};font-size:${titleSize}px;font-weight:700;line-height:1.1;max-width:100%;overflow-wrap:anywhere;animation:rise .9s cubic-bezier(.2,.7,.2,1) both,leave .6s ease-in ${out}s forwards}
#rule{width:${Math.round(short * 0.18)}px;height:${Math.max(4, Math.round(short * 0.008))}px;background:${accent};transform-origin:center;animation:grow .7s ease-out .5s both,leave .6s ease-in ${out}s forwards}
#subtitle{margin:0;color:${ink};font-family:${fontStack(kit.bodyFont)};font-size:${subtitleSize}px;line-height:1.35;max-width:90%;opacity:.92;animation:fade .8s ease-out .8s both,leave .6s ease-in ${out}s forwards}
@keyframes rise{from{opacity:0;transform:translateY(${Math.round(short * 0.08)}px)}to{opacity:1;transform:none}}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes fade{from{opacity:0}to{opacity:.92}}
@keyframes leave{to{opacity:0}}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${seconds}" data-width="${width}" data-height="${height}">
<div id="stack" class="clip" data-start="0" data-duration="${seconds}" data-track-index="0">
<h1 id="title">${escapeHtml(input.title.trim())}</h1>
<div id="rule"></div>
${subtitle}
</div>
</div>
</body>
</html>
`;
}
