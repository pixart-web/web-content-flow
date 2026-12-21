// Fases 10 e 11 (Brand Kit, Graphic Design): a composition is laid out from
// content and a brand kit for a given format, so the same piece can be
// re-laid for another format instead of being cropped. Text is fitted to
// its box (wrapped, then shrunk); a title that still does not fit is
// reported, never cut.

export type Format = Readonly<{
  id: string;
  label: string;
  width: number;
  height: number;
}>;

export const FORMATS = {
  square: { id: "square", label: "Square post", width: 1080, height: 1080 },
  story: { id: "story", label: "Vertical story", width: 1080, height: 1920 },
  landscape: { id: "landscape", label: "Link card", width: 1200, height: 628 },
} as const satisfies Record<string, Format>;

export type FontRole = "sans" | "serif" | "mono";

export type BrandKit = Readonly<{
  background: string;
  surface: string;
  text: string;
  primary: string;
  accent: string;
  headingFont: { name: string; role: FontRole };
  bodyFont: { name: string; role: FontRole };
  logoSvg?: string | null;
}>;

export type CompositionContent = Readonly<{
  title: string;
  body?: string;
  cta?: string;
}>;

export type TextBlock = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
  size: number;
  lineHeight: number;
  lines: readonly string[];
  fits: boolean;
}>;

export type Layout = Readonly<{
  format: Format;
  kit: BrandKit;
  margin: number;
  logo: { x: number; y: number; width: number; height: number } | null;
  title: TextBlock;
  body: TextBlock | null;
  cta: (TextBlock & { padding: number }) | null;
}>;

// Average glyph advance as a share of the font size. Deliberately wide so
// real fonts end up narrower than the estimate, never wider. Calibrated on
// the widest common fallback, DejaVu in bold (Linux servers and CI), which
// is up to 19% wider than the old 0.58/0.6 figures.
const ADVANCE: Record<FontRole, number> = {
  sans: 0.7,
  serif: 0.69,
  mono: 0.62,
};

export const estimateWidth = (text: string, size: number, role: FontRole) =>
  [...text].reduce(
    (sum, char) =>
      sum +
      size *
        (char === " "
          ? 0.35
          : /[A-Z0-9MW@%]/.test(char)
            ? ADVANCE[role] * 1.15
            : /[iljt.,'!|:;]/.test(char)
              ? ADVANCE[role] * 0.5
              : ADVANCE[role]),
    0,
  );

function wrap(text: string, size: number, width: number, role: FontRole) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (estimateWidth(next, size, role) <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    // A word longer than the line is broken, never pushed off the canvas.
    let rest = word;
    while (estimateWidth(rest, size, role) > width && rest.length > 1) {
      let cut = rest.length - 1;
      while (
        cut > 1 &&
        estimateWidth(`${rest.slice(0, cut)}-`, size, role) > width
      )
        cut -= 1;
      lines.push(`${rest.slice(0, cut)}-`);
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines;
}

export function fitText(
  text: string,
  box: { x: number; y: number; width: number; height: number },
  options: { max: number; min: number; role: FontRole; lineHeight?: number },
): TextBlock {
  const ratio = options.lineHeight ?? 1.15;
  for (let size = options.max; size >= options.min; size -= 2) {
    const lines = wrap(text, size, box.width, options.role);
    if (lines.length * size * ratio <= box.height)
      return { ...box, size, lineHeight: size * ratio, lines, fits: true };
  }
  const lines = wrap(text, options.min, box.width, options.role);
  return {
    ...box,
    size: options.min,
    lineHeight: options.min * ratio,
    lines,
    fits: lines.length * options.min * ratio <= box.height,
  };
}

export function layoutComposition(
  content: CompositionContent,
  kit: BrandKit,
  format: Format,
): Layout {
  const short = Math.min(format.width, format.height);
  const margin = Math.round(short * 0.08);
  const innerWidth = format.width - margin * 2;
  const tall = format.height / format.width > 1.3;
  const logoHeight = kit.logoSvg ? Math.round(short * 0.09) : 0;
  const logo = kit.logoSvg
    ? { x: margin, y: margin, width: logoHeight * 3, height: logoHeight }
    : null;
  const ctaHeight = content.cta ? Math.round(short * 0.1) : 0;
  const top = margin + (logo ? logoHeight + margin * 0.6 : 0);
  const bottom =
    format.height - margin - (content.cta ? ctaHeight + margin * 0.5 : 0);
  const available = bottom - top;
  const titleShare = content.body ? (tall ? 0.5 : 0.58) : 1;
  const title = fitText(
    content.title,
    {
      x: margin,
      y: top + (tall ? available * 0.12 : 0),
      width: innerWidth,
      height: available * titleShare - (tall ? available * 0.12 : 0),
    },
    {
      max: Math.round(short * 0.12),
      min: Math.round(short * 0.035),
      role: kit.headingFont.role,
      lineHeight: 1.1,
    },
  );
  const titleBottom = title.y + title.lines.length * title.lineHeight;
  const body = content.body
    ? fitText(
        content.body,
        {
          x: margin,
          y: titleBottom + margin * 0.4,
          width: innerWidth,
          height: bottom - (titleBottom + margin * 0.4),
        },
        {
          max: Math.round(short * 0.045),
          min: Math.round(short * 0.025),
          role: kit.bodyFont.role,
          lineHeight: 1.35,
        },
      )
    : null;
  const cta = content.cta
    ? {
        ...fitText(
          content.cta,
          {
            x: margin,
            y: format.height - margin - ctaHeight,
            width: innerWidth * 0.7,
            height: ctaHeight,
          },
          {
            max: Math.round(ctaHeight * 0.42),
            min: Math.round(ctaHeight * 0.25),
            role: kit.bodyFont.role,
            lineHeight: 1.1,
          },
        ),
        padding: Math.round(ctaHeight * 0.3),
      }
    : null;
  return { format, kit, margin, logo, title, body, cta };
}

// Re-lay the same content for another format (fase 11).
export const resizeComposition = (
  layout: Layout,
  content: CompositionContent,
  format: Format,
) => layoutComposition(content, layout.kit, format);

export function layoutIssues(
  layout: Layout,
  content: CompositionContent,
): string[] {
  const issues: string[] = [];
  const words = (text: string) =>
    text.replace(/-\s?/g, "").split(/\s+/).filter(Boolean).join(" ");
  const check = (name: string, block: TextBlock | null, source?: string) => {
    if (!block || !source) return;
    if (!block.fits) issues.push(`The ${name} does not fit.`);
    if (words(block.lines.join(" ")) !== words(source.replace(/-/g, "")))
      issues.push(`The ${name} was cut.`);
    const right =
      block.x +
      Math.max(
        ...block.lines.map((line) =>
          estimateWidth(
            line,
            block.size,
            name === "title"
              ? layout.kit.headingFont.role
              : layout.kit.bodyFont.role,
          ),
        ),
      );
    const bottom = block.y + block.lines.length * block.lineHeight;
    if (
      block.x < layout.margin - 1 ||
      right > layout.format.width - layout.margin + 1 ||
      bottom > layout.format.height - layout.margin + 1
    )
      issues.push(`The ${name} leaves the safe area.`);
  };
  check("title", layout.title, content.title);
  check("text", layout.body, content.body);
  check("button", layout.cta, content.cta);
  return issues;
}

const escapeXml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const family = (font: BrandKit["headingFont"]) =>
  `${font.name.replace(/[^\w\s-]/g, "")}, ${font.role === "serif" ? "Georgia, serif" : font.role === "mono" ? "Menlo, monospace" : "Helvetica, Arial, sans-serif"}`;

function textSvg(
  block: TextBlock,
  fill: string,
  font: BrandKit["headingFont"],
  weight: number,
) {
  return block.lines
    .map(
      (line, index) =>
        `<text x="${block.x}" y="${(block.y + block.size * 0.92 + index * block.lineHeight).toFixed(1)}" font-family="${family(font)}" font-size="${block.size}" font-weight="${weight}" fill="${fill}">${escapeXml(line)}</text>`,
    )
    .join("");
}

export function renderCompositionSvg(layout: Layout) {
  const { format, kit } = layout;
  const parts = [
    `<rect width="${format.width}" height="${format.height}" fill="${kit.background}"/>`,
    `<rect x="0" y="${format.height - layout.margin * 0.35}" width="${format.width}" height="${layout.margin * 0.35}" fill="${kit.accent}"/>`,
  ];
  if (layout.logo && kit.logoSvg) {
    const inner = kit.logoSvg
      .replace(/<metadata[\s\S]*?<\/metadata>/, "")
      .replace(
        /^<svg\b/,
        `<svg x="${layout.logo.x}" y="${layout.logo.y}" width="${layout.logo.width}" height="${layout.logo.height}" preserveAspectRatio="xMinYMid meet"`,
      );
    parts.push(inner);
  }
  parts.push(textSvg(layout.title, kit.text, kit.headingFont, 700));
  if (layout.body)
    parts.push(textSvg(layout.body, kit.text, kit.bodyFont, 400));
  if (layout.cta) {
    const width =
      Math.max(
        ...layout.cta.lines.map((line) =>
          estimateWidth(line, layout.cta!.size, kit.bodyFont.role),
        ),
      ) +
      layout.cta.padding * 2;
    parts.push(
      `<rect x="${layout.cta.x}" y="${layout.cta.y}" width="${width.toFixed(0)}" height="${layout.cta.height}" rx="${layout.cta.height / 2}" fill="${kit.primary}"/>`,
      textSvg(
        {
          ...layout.cta,
          x: layout.cta.x + layout.cta.padding,
          y:
            layout.cta.y +
            (layout.cta.height -
              layout.cta.lines.length * layout.cta.lineHeight) /
              2,
        },
        kit.surface,
        kit.bodyFont,
        700,
      ),
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${format.width}" height="${format.height}" viewBox="0 0 ${format.width} ${format.height}">${parts.join("")}</svg>`;
}
