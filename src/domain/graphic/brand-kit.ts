import type { BrandKit, FontRole } from "./composition";

// Fase 10: the brand kit comes from the Brand Profile (palette and
// typography) and the newest logo. A profile version gives one kit, so
// restoring an older version brings its kit back everywhere.

type ProfileLike = {
  colorPalette?: { name?: string; hex?: string; role?: string }[];
  typographyRecommendations?: string[];
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [
    number,
    number,
  ];
  return (x + 0.05) / (y + 0.05);
};

const NOT_FONT_NAMES =
  /^(use|headings?|titles?|body|text|paragraphs?|a|an|the|for|and|clean|modern|bold|serif|sans|sans-serif|mono|monospace)$/i;

function fontFrom(
  line: string | undefined,
  fallback: string,
): { name: string; role: FontRole } {
  const text = line ?? "";
  const role: FontRole =
    /serif|georgia|garamond|playfair|merriweather|times/i.test(text) &&
    !/sans/i.test(text)
      ? "serif"
      : /mono|code|courier/i.test(text)
        ? "mono"
        : "sans";
  // A named font is a run of capitalised words, e.g. "Playfair Display".
  const named = (text.match(/[A-Z][A-Za-z0-9]+(?: [A-Z][A-Za-z0-9]+)*/g) ?? [])
    .map((run) =>
      run
        .split(" ")
        .filter((word) => !NOT_FONT_NAMES.test(word))
        .join(" "),
    )
    .find((run) => run.length >= 3);
  const generic =
    role === "serif" ? "Georgia" : role === "mono" ? "Menlo" : fallback;
  return { name: named?.slice(0, 40) ?? generic, role };
}

export function brandKitFromProfile(
  profile: ProfileLike,
  logoSvg?: string | null,
): BrandKit {
  const palette = (profile.colorPalette ?? []).filter(
    (color): color is { name?: string; hex: string; role?: string } =>
      typeof color.hex === "string" && /^#[0-9a-fA-F]{6}$/.test(color.hex),
  );
  const byRole = (pattern: RegExp) =>
    palette.find((color) =>
      pattern.test(`${color.role ?? ""} ${color.name ?? ""}`),
    )?.hex;
  const primary = byRole(/primary|main|brand/i) ?? palette[0]?.hex ?? "#4F46E5";
  const accent =
    byRole(/accent|highlight|secondary/i) ?? palette[1]?.hex ?? primary;
  const background = byRole(/background|base|neutral|light/i) ?? "#FFFFFF";
  const text =
    contrastRatio("#111111", background) >= contrastRatio("#FFFFFF", background)
      ? "#111111"
      : "#FFFFFF";
  const surface =
    contrastRatio("#FFFFFF", primary) >= contrastRatio("#111111", primary)
      ? "#FFFFFF"
      : "#111111";
  const typography = profile.typographyRecommendations ?? [];
  const heading =
    typography.find((line) => /head|title|display/i.test(line)) ??
    typography[0];
  const body =
    typography.find((line) => /body|text|paragraph/i.test(line)) ??
    typography[1] ??
    heading;
  return {
    background,
    surface,
    text,
    primary,
    accent,
    headingFont: fontFrom(heading, "Helvetica"),
    bodyFont: fontFrom(body, "Helvetica"),
    logoSvg: logoSvg ?? null,
  };
}
