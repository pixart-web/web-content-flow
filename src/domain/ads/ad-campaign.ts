import {
  type BrandKit,
  type CompositionContent,
  type Format,
  layoutComposition,
  layoutIssues,
  renderCompositionSvg,
} from "@/domain/graphic/composition";

// Fase 34 (Ads Studio): one campaign laid out in several ad formats. Each
// format is checked for text that is cut or does not fit, and for the
// platform's character limits; a format with any issue is not exported.

export const AD_FORMATS = {
  feed: { id: "feed", label: "Feed (1:1)", width: 1080, height: 1080 },
  story: { id: "story", label: "Story (9:16)", width: 1080, height: 1920 },
  display: {
    id: "display",
    label: "Display rectangle (300×250)",
    width: 300,
    height: 250,
  },
  leaderboard: {
    id: "leaderboard",
    label: "Leaderboard (728×90)",
    width: 728,
    height: 90,
  },
} as const satisfies Record<string, Format>;

// Common limits for the text drawn on the image.
export const AD_TEXT_LIMITS = { title: 40, body: 125, cta: 20 } as const;

// Below this the text "fits" only because it is unreadable.
export const AD_MIN_FONT_PX = 10;

export type AdFormatResult = Readonly<{
  format: Format;
  issues: readonly string[];
  exportable: boolean;
  svg: string | null;
}>;

export function textLimitIssues(content: CompositionContent) {
  const issues: string[] = [];
  if (content.title.length > AD_TEXT_LIMITS.title)
    issues.push(`The title is longer than ${AD_TEXT_LIMITS.title} characters.`);
  if ((content.body?.length ?? 0) > AD_TEXT_LIMITS.body)
    issues.push(`The text is longer than ${AD_TEXT_LIMITS.body} characters.`);
  if ((content.cta?.length ?? 0) > AD_TEXT_LIMITS.cta)
    issues.push(`The button is longer than ${AD_TEXT_LIMITS.cta} characters.`);
  return issues;
}

export function buildAdCampaign(
  content: CompositionContent,
  kit: BrandKit,
  formats: readonly Format[],
) {
  const limits = textLimitIssues(content);
  const results: AdFormatResult[] = formats.map((format) => {
    const layout = layoutComposition(content, kit, format);
    const tiny = (
      [
        ["title", layout.title],
        ["text", layout.body],
        ["button", layout.cta],
      ] as const
    )
      .filter(([, block]) => block && block.size < AD_MIN_FONT_PX)
      .map(([name]) => `The ${name} is too small to read in ${format.label}.`);
    const issues = [...limits, ...layoutIssues(layout, content), ...tiny];
    return {
      format,
      issues,
      exportable: issues.length === 0,
      svg: issues.length === 0 ? renderCompositionSvg(layout) : null,
    };
  });
  return { results, exportable: results.every((result) => result.exportable) };
}
