import type { BrandProfile } from "./brand-profile-schema";

export type GuidelineAsset = {
  name: string;
  kind: string;
  role: string | null;
  mimeType: string;
  altText: string | null;
  dataUri?: string;
};

type Input = {
  brandName: string;
  projectName: string;
  profile: BrandProfile;
  versionNumber: number;
  assets: GuidelineAsset[];
  generatedAt: Date;
};

const escape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function sections(profile: BrandProfile) {
  return [
    { title: "Brand summary", text: profile.brandSummary },
    { title: "Positioning", text: profile.positioning },
    { title: "Value proposition", text: profile.valueProposition },
    { title: "Mission", text: profile.mission },
    { title: "Vision", text: profile.vision },
    { title: "Values", list: profile.values },
    { title: "Audience", text: profile.targetAudienceSummary },
    { title: "Customer problem", text: profile.customerProblem },
    { title: "Brand promise", text: profile.brandPromise },
    { title: "Slogan", text: profile.slogan },
    { title: "Personality", list: profile.personality },
    { title: "Tone of voice", list: profile.toneOfVoice },
    { title: "Writing guidelines", list: profile.writingGuidelines },
    { title: "Words to use", list: profile.wordsToUse },
    { title: "Words to avoid", list: profile.wordsToAvoid },
    { title: "Visual direction", text: profile.visualDirection },
    { title: "Typography", list: profile.typographyRecommendations },
    { title: "Image direction", text: profile.imageDirection },
    { title: "Key messages", list: profile.keyMarketingMessages },
    { title: "Calls to action", list: profile.primaryCallsToAction },
  ].filter((section) => (section.list ? section.list.length : section.text));
}

/** Brand guidelines as Markdown, from the current Brand Profile and kit. */
export function guidelinesMarkdown(input: Input) {
  const { profile } = input;
  const lines = [
    `# ${input.brandName} — Brand guidelines`,
    "",
    `Brand Profile v${input.versionNumber} · ${input.generatedAt.toISOString().slice(0, 10)}`,
    "",
  ];
  for (const section of sections(profile)) {
    lines.push(`## ${section.title}`, "");
    if (section.list) lines.push(...section.list.map((item) => `- ${item}`));
    else lines.push(section.text!);
    lines.push("");
  }
  lines.push("## Colour palette", "", "| Name | Hex | Role |", "|---|---|---|");
  lines.push(
    ...profile.colorPalette.map((c) => `| ${c.name} | ${c.hex} | ${c.role} |`),
  );
  const kit = input.assets.filter(
    (a) => a.kind === "LOGO" || a.kind === "FONT",
  );
  if (kit.length) {
    lines.push("", "## Brand kit", "");
    lines.push(
      ...kit.map(
        (a) =>
          `- ${a.kind === "LOGO" ? "Logo" : "Font"}: ${a.name}${a.role ? ` (${a.role})` : ""}`,
      ),
    );
  }
  return lines.join("\n") + "\n";
}

/** A standalone, printable HTML document (Save as PDF from the browser). */
export function guidelinesHtml(input: Input) {
  const { profile } = input;
  const logos = input.assets.filter((a) => a.kind === "LOGO" && a.dataUri);
  const fonts = input.assets.filter((a) => a.kind === "FONT");
  const body = sections(profile)
    .map(
      (section) =>
        `<section><h2>${escape(section.title)}</h2>${
          section.list
            ? `<ul>${section.list.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>`
            : `<p>${escape(section.text!)}</p>`
        }</section>`,
    )
    .join("\n");
  const palette = profile.colorPalette
    .map(
      (c) =>
        `<figure class="swatch"><span style="background:${c.hex}"></span><figcaption><strong>${escape(c.name)}</strong><br>${c.hex}<br>${escape(c.role)}</figcaption></figure>`,
    )
    .join("");
  const logoBlock = logos.length
    ? `<section><h2>Logos</h2><div class="logos">${logos
        .map(
          (logo) =>
            `<figure><img src="${logo.dataUri}" alt="${escape(logo.altText ?? logo.name)}"><figcaption>${escape(logo.name)}${logo.role ? ` · ${escape(logo.role)}` : ""}</figcaption></figure>`,
        )
        .join("")}</div></section>`
    : "";
  const fontBlock = fonts.length
    ? `<section><h2>Font files</h2><ul>${fonts
        .map(
          (font) =>
            `<li>${escape(font.name)}${font.role ? ` · ${escape(font.role)}` : ""}</li>`,
        )
        .join("")}</ul></section>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escape(input.brandName)} — Brand guidelines</title>
<style>
body{font:16px/1.55 system-ui,sans-serif;color:#1d1d1f;max-width:52rem;margin:3rem auto;padding:0 1.5rem}
h1{font-size:2.4rem;margin:0}h2{font-size:1.15rem;margin:2rem 0 .5rem;border-bottom:1px solid #ddd;padding-bottom:.3rem}
.meta{color:#666}.palette{display:flex;flex-wrap:wrap;gap:1rem}.swatch{margin:0;width:9rem}
.swatch span{display:block;height:5rem;border-radius:.5rem;border:1px solid #ccc}
.logos{display:flex;flex-wrap:wrap;gap:1.5rem}.logos figure{margin:0}.logos img{max-height:6rem;max-width:14rem}
@media print{body{margin:0}section{break-inside:avoid}}
</style></head><body>
<header><h1>${escape(input.brandName)}</h1><p class="meta">Brand guidelines · ${escape(input.projectName)} · Brand Profile v${input.versionNumber} · ${input.generatedAt.toISOString().slice(0, 10)}</p></header>
${logoBlock}
<section><h2>Colour palette</h2><div class="palette">${palette}</div></section>
${fontBlock}
${body}
</body></html>
`;
}
