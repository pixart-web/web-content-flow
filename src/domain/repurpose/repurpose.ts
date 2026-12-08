import { z } from "zod";

/** Where a piece can be turned into new content. Each target becomes new,
 * separate items that go through approval like any other generation. */
export const REPURPOSE_TARGETS = {
  SOCIAL_POSTS: {
    label: "Social posts",
    hint: "One post per platform you choose, from the main points.",
  },
  SOCIAL_CAROUSEL: {
    label: "Social carousel",
    hint: "A slide-by-slide carousel with a caption.",
  },
  NEWSLETTER: {
    label: "Newsletter",
    hint: "A newsletter issue built on this piece.",
  },
  MARKETING_EMAIL: {
    label: "Marketing email",
    hint: "One email with a subject line and a call to action.",
  },
  HEADLINE_SET: {
    label: "Headlines and CTAs",
    hint: "Headline, subheadline and call-to-action options to test.",
  },
  NEWS_ARTICLE: {
    label: "News article",
    hint: "A news-style article for the website or press page.",
  },
} as const;

export type RepurposeTarget = keyof typeof REPURPOSE_TARGETS;

export const RepurposeRequestSchema = z.object({
  target: z.enum(
    Object.keys(REPURPOSE_TARGETS) as [RepurposeTarget, ...RepurposeTarget[]],
  ),
  platforms: z
    .array(
      z.enum(["INSTAGRAM", "FACEBOOK", "LINKEDIN", "X", "TIKTOK", "YOUTUBE"]),
    )
    .max(6)
    .default([]),
});

/** The source text the model receives, trimmed to fit the topic field. */
export function repurposeTopic(title: string, text: string, max = 480) {
  const clean = text.replace(/\s+/g, " ").trim();
  const head = `Repurpose "${title.slice(0, 120)}": `;
  const room = Math.max(0, max - head.length);
  return head + (clean.length > room ? `${clean.slice(0, room - 1)}…` : clean);
}
