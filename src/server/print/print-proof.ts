import sharp from "sharp";

// Fase 17 (Print & Publishing): an A4 proof as PDF, written here without a
// PDF library. The artwork is rendered at 300 dpi including a 3 mm bleed,
// so the file carries no fonts to go missing at the printer. TrimBox and
// BleedBox tell the printer where to cut.

export const MM_TO_PT = 72 / 25.4;
export const A4_MM = { width: 210, height: 297 } as const;
export const BLEED_MM = 3;
export const PRINT_DPI = 300;

const pxFor = (mm: number, dpi: number) => Math.round((mm / 25.4) * dpi);
const pt = (mm: number) => Number((mm * MM_TO_PT).toFixed(3));

// The SVG is drawn for the trim size; the bleed extends its edges (the
// background is repeated outwards by scaling a little past the trim).
export async function renderPrintArtwork(svg: string, dpi = PRINT_DPI) {
  const trim = {
    width: pxFor(A4_MM.width, dpi),
    height: pxFor(A4_MM.height, dpi),
  };
  const bleed = pxFor(BLEED_MM, dpi);
  const art = await sharp(Buffer.from(svg), { density: dpi })
    .resize(trim.width, trim.height, { fit: "fill" })
    .flatten({ background: "#FFFFFF" })
    .toBuffer();
  return sharp(art)
    .extend({
      top: bleed,
      bottom: bleed,
      left: bleed,
      right: bleed,
      extendWith: "copy",
    })
    .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
    .toBuffer({ resolveWithObject: true });
}

export async function buildPrintProofPdf(
  svg: string,
  options: { title?: string; dpi?: number } = {},
) {
  const dpi = options.dpi ?? PRINT_DPI;
  const { data: jpeg, info } = await renderPrintArtwork(svg, dpi);
  const media = {
    width: pt(A4_MM.width + BLEED_MM * 2),
    height: pt(A4_MM.height + BLEED_MM * 2),
  };
  const b = pt(BLEED_MM);
  const trimBox = [
    b,
    b,
    pt(A4_MM.width + BLEED_MM),
    pt(A4_MM.height + BLEED_MM),
  ];
  const content = `q ${media.width} 0 0 ${media.height} 0 0 cm /Art Do Q`;
  const title = (options.title ?? "Print proof")
    .replace(/[()\\]/g, "")
    .slice(0, 120);
  const objects: (string | Buffer)[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${media.width} ${media.height}] /BleedBox [0 0 ${media.width} ${media.height}] /TrimBox [${trimBox.join(" ")}] /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>`,
    Buffer.concat([
      Buffer.from(
        `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      ),
      jpeg,
      Buffer.from("\nendstream"),
    ]),
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Title (${title}) /Producer (Web Content Flow) >>`,
  ];
  const chunks: Buffer[] = [
    Buffer.from("%PDF-1.6\n%\xE2\xE3\xCF\xD3\n", "latin1"),
  ];
  const offsets: number[] = [];
  let length = chunks[0]!.length;
  objects.forEach((object, index) => {
    offsets.push(length);
    const body = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`),
      typeof object === "string" ? Buffer.from(object) : object,
      Buffer.from("\nendobj\n"),
    ]);
    chunks.push(body);
    length += body.length;
  });
  const xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${length}\n%%EOF\n`;
  chunks.push(Buffer.from(xref));
  return Buffer.concat(chunks);
}

// Preflight of a PDF: page boxes, image resolution and fonts. Written for
// simple PDFs like the proofs above; anything it cannot read is reported.
export type Preflight = Readonly<{
  pages: number;
  trimMm: { width: number; height: number } | null;
  bleedMm: number | null;
  imageDpi: number | null;
  fonts: readonly { name: string; embedded: boolean }[];
  issues: readonly string[];
}>;

const numbers = (text: string | undefined) =>
  (text ?? "").trim().split(/\s+/).map(Number);

export function preflightPdf(
  pdf: Buffer,
  expected = { ...A4_MM, bleed: BLEED_MM, dpi: PRINT_DPI },
): Preflight {
  const text = pdf.toString("latin1");
  const issues: string[] = [];
  const pages = (text.match(/\/Type\s*\/Page\b/g) ?? []).length;
  const media = numbers(text.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1]);
  const trim = numbers(text.match(/\/TrimBox\s*\[([^\]]+)\]/)?.[1]);
  const bleedBox = numbers(text.match(/\/BleedBox\s*\[([^\]]+)\]/)?.[1]);
  let trimMm = null;
  let bleedMm = null;
  if (trim.length === 4 && media.length === 4) {
    trimMm = {
      width: Number(((trim[2]! - trim[0]!) / MM_TO_PT).toFixed(2)),
      height: Number(((trim[3]! - trim[1]!) / MM_TO_PT).toFixed(2)),
    };
    const box = bleedBox.length === 4 ? bleedBox : media;
    bleedMm = Number(
      (
        Math.min(
          trim[0]! - box[0]!,
          trim[1]! - box[1]!,
          box[2]! - trim[2]!,
          box[3]! - trim[3]!,
        ) / MM_TO_PT
      ).toFixed(2),
    );
  } else issues.push("The PDF has no TrimBox, so the cut size is unknown.");
  if (pages !== 1) issues.push(`Expected 1 page, found ${pages}.`);
  if (
    trimMm &&
    (Math.abs(trimMm.width - expected.width) > 0.5 ||
      Math.abs(trimMm.height - expected.height) > 0.5)
  )
    issues.push(
      `The page is ${trimMm.width} × ${trimMm.height} mm, not ${expected.width} × ${expected.height} mm.`,
    );
  if (bleedMm !== null && bleedMm + 0.05 < expected.bleed)
    issues.push(`The bleed is ${bleedMm} mm; ${expected.bleed} mm is needed.`);
  const width = Number(
    text.match(/\/Subtype\s*\/Image[^>]*\/Width\s+(\d+)/)?.[1] ?? NaN,
  );
  const imageDpi =
    Number.isFinite(width) && media.length === 4
      ? Math.round(width / ((media[2]! - media[0]!) / 72))
      : null;
  if (imageDpi !== null && imageDpi < expected.dpi - 2)
    issues.push(
      `The artwork is ${imageDpi} dpi; ${expected.dpi} dpi is needed.`,
    );
  const fonts = [...text.matchAll(/\/Type\s*\/Font[\s\S]*?>>/g)].map(
    (match) => ({
      name: match[0].match(/\/BaseFont\s*\/([^\s/>]+)/)?.[1] ?? "unnamed",
      embedded:
        /\/FontFile[23]?\b/.test(text) &&
        /\/FontDescriptor/.test(match[0] + text),
    }),
  );
  for (const font of fonts)
    if (!font.embedded) issues.push(`The font ${font.name} is not embedded.`);
  return { pages, trimMm, bleedMm, imageDpi, fonts, issues };
}
