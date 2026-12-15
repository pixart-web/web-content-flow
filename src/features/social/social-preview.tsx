import type { SocialSnapshot } from "@/domain/social/social-schemas";

// A neutral mock-up of how the piece reads on its network. It is a preview of
// length and structure, not a copy of the network's interface.
const LIMITS: Record<string, { label: string; visible: number; max: number }> =
  {
    INSTAGRAM: { label: "Instagram", visible: 125, max: 2200 },
    FACEBOOK: { label: "Facebook", visible: 480, max: 63206 },
    LINKEDIN: { label: "LinkedIn", visible: 210, max: 3000 },
    X: { label: "X", visible: 280, max: 280 },
    TIKTOK: { label: "TikTok", visible: 100, max: 4000 },
    YOUTUBE: { label: "YouTube", visible: 150, max: 5000 },
  };

function textOf(snapshot: SocialSnapshot) {
  switch (snapshot.contentType) {
    case "SOCIAL_POST":
      return [snapshot.hook, snapshot.body, snapshot.callToAction]
        .filter(Boolean)
        .join("\n\n");
    case "SOCIAL_CAROUSEL":
      return snapshot.caption;
    case "SOCIAL_CAPTION":
      return [snapshot.caption, snapshot.callToAction]
        .filter(Boolean)
        .join("\n\n");
    default:
      return "";
  }
}

export function SocialPreview({
  snapshot,
  brandName,
}: {
  snapshot: SocialSnapshot;
  brandName: string;
}) {
  const limit = LIMITS[snapshot.platform] ?? LIMITS.INSTAGRAM!;
  const text = textOf(snapshot);
  const hashtags =
    "hashtags" in snapshot && Array.isArray(snapshot.hashtags)
      ? (snapshot.hashtags as string[]).map((tag) => `#${tag}`).join(" ")
      : "";
  const full = [text, hashtags].filter(Boolean).join("\n\n");
  const folded = full.length > limit.visible;
  const frames =
    snapshot.contentType === "SOCIAL_CAROUSEL"
      ? snapshot.slides.map((slide) => ({
          id: slide.id,
          title: slide.headline,
          body: slide.body,
        }))
      : snapshot.contentType === "SOCIAL_STORY"
        ? snapshot.frames.map((frame) => ({
            id: frame.id,
            title: frame.headline ?? "",
            body: frame.body,
          }))
        : [];
  return (
    <section
      aria-labelledby="social-preview-heading"
      className="border-default bg-surface rounded-card border p-5"
    >
      <h3 className="font-semibold" id="social-preview-heading">
        Preview · {limit.label}
      </h3>
      <p className="text-secondary mt-1 text-sm">
        {full.length} characters
        {full.length > limit.max
          ? ` · over the ${limit.max}-character limit`
          : folded
            ? ` · about ${limit.visible} show before “more”`
            : " · shown in full"}
      </p>
      <div className="border-default bg-surface-subtle rounded-card mx-auto mt-4 max-w-sm border p-4">
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="bg-action-primary text-inverse flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold"
          >
            {brandName.charAt(0).toUpperCase()}
          </span>
          <span className="text-sm font-semibold">{brandName}</span>
        </div>
        {frames.length ? (
          <ol
            aria-label={
              snapshot.contentType === "SOCIAL_STORY"
                ? "Story frames"
                : "Slides"
            }
            className="mt-3 flex snap-x gap-2 overflow-x-auto pb-2"
          >
            {frames.map((frame, index) => (
              <li
                className={`border-default bg-surface flex shrink-0 snap-start flex-col justify-center rounded-lg border p-3 text-center ${
                  snapshot.contentType === "SOCIAL_STORY"
                    ? "h-64 w-36"
                    : "h-48 w-48"
                }`}
                key={frame.id}
              >
                <span className="text-secondary text-xs">
                  {index + 1}/{frames.length}
                </span>
                {frame.title ? (
                  <strong className="mt-1 text-sm">{frame.title}</strong>
                ) : null}
                <span className="mt-1 line-clamp-5 text-xs">{frame.body}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {full ? (
          <p className="mt-3 text-sm whitespace-pre-line">
            {folded ? `${full.slice(0, limit.visible).trimEnd()}… ` : full}
            {folded ? <span className="text-secondary">more</span> : null}
          </p>
        ) : null}
      </div>
    </section>
  );
}
