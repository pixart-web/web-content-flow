import sharp from "sharp";

import { svgStructureIssues } from "@/domain/logo/logo-spec";

// Fase 09: check an exported logo SVG the way it will be used: render it at
// several sizes and confirm the background is transparent and the mark
// keeps the same proportions at every size.

export const CHECK_WIDTHS = [32, 256, 1024] as const;

export type LogoCheck = Readonly<{
  ok: boolean;
  issues: readonly string[];
  renders: readonly {
    width: number;
    height: number;
    transparentCorners: boolean;
    transparentShare: number;
    box: { left: number; top: number; right: number; bottom: number };
  }[];
}>;

async function renderAt(svg: string, width: number) {
  const { data, info } = await sharp(Buffer.from(svg), { density: 72 * 8 })
    .resize({ width })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alpha = (x: number, y: number) =>
    data[(y * info.width + x) * info.channels + 3]!;
  let transparent = 0;
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < info.height; y += 1)
    for (let x = 0; x < info.width; x += 1) {
      if (alpha(x, y) === 0) {
        transparent += 1;
        continue;
      }
      if (alpha(x, y) < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  const corners = [
    [0, 0],
    [info.width - 1, 0],
    [0, info.height - 1],
    [info.width - 1, info.height - 1],
  ] as const;
  return {
    width: info.width,
    height: info.height,
    transparentCorners: corners.every(([x, y]) => alpha(x, y) === 0),
    transparentShare: transparent / (info.width * info.height),
    // Relative to the canvas, so sizes can be compared.
    box: {
      left: left / info.width,
      top: top / info.height,
      right: (right + 1) / info.width,
      bottom: (bottom + 1) / info.height,
    },
  };
}

export async function checkLogoSvg(svg: string): Promise<LogoCheck> {
  const issues = [...svgStructureIssues(svg)];
  const renders = [];
  for (const width of CHECK_WIDTHS) renders.push(await renderAt(svg, width));
  if (renders.some((render) => !render.transparentCorners))
    issues.push("The background is not transparent.");
  if (renders.some((render) => render.transparentShare < 0.05))
    issues.push("The logo fills the whole canvas, so it has a background.");
  // Each render's height must follow the largest one's aspect ratio, to
  // within a pixel of rounding.
  const reference = renders.at(-1)!;
  if (
    renders.some(
      (render) =>
        Math.abs(
          render.height - (render.width * reference.height) / reference.width,
        ) > 1,
    )
  )
    issues.push("The proportions change with the size.");
  // The mark's box (relative) must match between the medium and large
  // renders; the smallest one is allowed a pixel of rounding.
  const [, medium, large] = renders as [
    (typeof renders)[number],
    (typeof renders)[number],
    (typeof renders)[number],
  ];
  const drift = Math.max(
    ...(["left", "top", "right", "bottom"] as const).map((side) =>
      Math.abs(medium.box[side] - large.box[side]),
    ),
  );
  if (drift > 0.02) issues.push("The logo moves or stretches when scaled.");
  return { ok: issues.length === 0, issues, renders };
}
