import type { SeoCheck, SeoCheckStatus } from "./seo-audit";

// ALT text audit for the project's image assets. Offline, rule-based.
export type AltImage = { id: string; name: string; altText: string | null };
export type AltImageReport = {
  id: string;
  name: string;
  altText: string | null;
  status: SeoCheckStatus;
  issues: string[];
};

const MAX_ALT = 125;
const FILE_LIKE = /\.(png|jpe?g|gif|webp|svg|avif|heic)$/i;
const FILLER =
  /^(image|picture|photo|graphic|img|foto|imagem|fotografia)\b(\s+(of|de|da|do))?/i;

export function auditImageAlt(image: AltImage): AltImageReport {
  const alt = image.altText?.trim() ?? "";
  const issues: string[] = [];
  let status: SeoCheckStatus = "pass";
  if (!alt) {
    issues.push("Missing ALT text.");
    status = "fail";
  } else {
    if (alt.length > MAX_ALT) {
      issues.push(
        `ALT text is ${alt.length} characters; keep it under ${MAX_ALT}.`,
      );
      status = "warn";
    }
    if (alt.length < 5 || FILE_LIKE.test(alt) || alt === image.name) {
      issues.push(
        "ALT text looks like a file name or is too short to describe the image.",
      );
      status = "fail";
    } else if (FILLER.test(alt)) {
      issues.push(
        'Drop "image of" / "photo of": screen readers already announce an image.',
      );
      if (status === "pass") status = "warn";
    }
  }
  return {
    id: image.id,
    name: image.name,
    altText: image.altText,
    status,
    issues,
  };
}

export function auditAltText(images: AltImage[]): {
  images: AltImageReport[];
  check: SeoCheck;
} {
  const reports = images.map(auditImageAlt);
  const seen = new Map<string, number>();
  for (const report of reports) {
    const key = report.altText?.trim().toLocaleLowerCase();
    if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  for (const report of reports) {
    const key = report.altText?.trim().toLocaleLowerCase();
    if (key && (seen.get(key) ?? 0) > 1) {
      report.issues.push(
        "Same ALT text as another image; describe what differs.",
      );
      if (report.status === "pass") report.status = "warn";
    }
  }
  const failing = reports.filter((report) => report.status === "fail").length;
  const warning = reports.filter((report) => report.status === "warn").length;
  const check: SeoCheck = {
    id: "image-alt",
    label: "Image ALT text",
    status:
      images.length === 0
        ? "pass"
        : failing
          ? "fail"
          : warning
            ? "warn"
            : "pass",
    detail:
      images.length === 0
        ? "No images in the asset library yet."
        : failing || warning
          ? `${failing} image(s) need ALT text and ${warning} could be improved, out of ${images.length}.`
          : `All ${images.length} image(s) have descriptive ALT text.`,
  };
  return { images: reports, check };
}
