import { z } from "zod";

// Fase 09 (Logo & Vector Studio): a logo is a small, editable spec that
// renders to a self-contained SVG. The spec travels inside the SVG
// (<metadata>), so an exported file can be reopened and edited again.

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #1A2B3C.");

export const logoShapes = ["circle", "rounded", "hexagon", "none"] as const;
export const logoLayouts = ["icon", "horizontal", "stacked"] as const;
export const logoFonts = ["sans", "serif", "mono"] as const;

export const LogoSpecSchema = z
  .object({
    version: z.literal(1),
    name: z.string().trim().min(1).max(40),
    initials: z.string().trim().min(1).max(3),
    shape: z.enum(logoShapes),
    layout: z.enum(logoLayouts),
    font: z.enum(logoFonts),
    primary: Hex,
    secondary: Hex,
  })
  .strict();
export type LogoSpec = z.infer<typeof LogoSpecSchema>;

const families: Record<LogoSpec["font"], string> = {
  sans: "Helvetica, Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "Menlo, 'Courier New', monospace",
};

const escapeXml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    parts.length >= 2
      ? parts.slice(0, 2).map((part) => part[0])
      : [...(parts[0] ?? "?")].slice(0, 2);
  return letters.join("").toUpperCase();
}

function mark(spec: LogoSpec, x: number, y: number, size: number) {
  const c = size / 2;
  const fill = spec.primary;
  const shape =
    spec.shape === "circle"
      ? `<circle cx="${x + c}" cy="${y + c}" r="${c}" fill="${fill}"/>`
      : spec.shape === "rounded"
        ? `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.22}" fill="${fill}"/>`
        : spec.shape === "hexagon"
          ? `<polygon points="${[0, 1, 2, 3, 4, 5]
              .map((i) => {
                const angle = (Math.PI / 3) * i - Math.PI / 2;
                return `${(x + c + c * Math.cos(angle)).toFixed(2)},${(y + c + c * Math.sin(angle)).toFixed(2)}`;
              })
              .join(" ")}" fill="${fill}"/>`
          : "";
  const textFill = spec.shape === "none" ? spec.primary : spec.secondary;
  return `${shape}<text x="${x + c}" y="${y + c}" dy="0.35em" text-anchor="middle" font-family="${families[spec.font]}" font-weight="700" font-size="${size * (spec.initials.length > 2 ? 0.34 : 0.42)}" fill="${textFill}">${escapeXml(spec.initials)}</text>`;
}

export function logoViewBox(spec: LogoSpec) {
  if (spec.layout === "icon") return { width: 100, height: 100 };
  if (spec.layout === "stacked") return { width: 160, height: 150 };
  return { width: 120 + spec.name.length * 19, height: 100 };
}

// No width/height and no background: the SVG scales to any size and stays
// transparent around the mark.
export function renderLogoSvg(input: LogoSpec) {
  const spec = LogoSpecSchema.parse(input);
  const { width, height } = logoViewBox(spec);
  const family = families[spec.font];
  let body: string;
  if (spec.layout === "icon") body = mark(spec, 4, 4, 92);
  else if (spec.layout === "stacked")
    body = `${mark(spec, 45, 4, 70)}<text x="80" y="128" dy="0.35em" text-anchor="middle" font-family="${family}" font-weight="700" font-size="22" fill="${spec.primary}">${escapeXml(spec.name)}</text>`;
  else
    body = `${mark(spec, 4, 8, 84)}<text x="104" y="50" dy="0.35em" font-family="${family}" font-weight="700" font-size="34" fill="${spec.primary}">${escapeXml(spec.name)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(spec.name)} logo"><metadata id="wcf-logo">${escapeXml(JSON.stringify(spec))}</metadata>${body}</svg>`;
}

const unescapeXml = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");

// Reopen an exported SVG: the spec it was made from, if it is one of ours.
export function parseLogoSvg(svg: string): LogoSpec | null {
  const match = svg.match(/<metadata id="wcf-logo">([^<]*)<\/metadata>/);
  if (!match) return null;
  try {
    const parsed = LogoSpecSchema.safeParse(JSON.parse(unescapeXml(match[1]!)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Structural checks that do not need rendering.
export function svgStructureIssues(svg: string): string[] {
  const issues: string[] = [];
  const root = svg.match(/<svg\b[^>]*>/)?.[0] ?? "";
  if (!/viewBox="0 0 [\d.]+ [\d.]+"/.test(root))
    issues.push("The SVG has no viewBox, so it cannot scale.");
  if (/\s(width|height)="\d/.test(root))
    issues.push("The SVG has a fixed pixel size.");
  if (/<(image|foreignObject)\b/.test(svg))
    issues.push("The SVG embeds a bitmap or HTML, so it is not pure vector.");
  if (/<script\b|\son\w+=/i.test(svg)) issues.push("The SVG contains scripts.");
  return issues;
}
