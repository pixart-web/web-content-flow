import { createHash } from "node:crypto";

import sharp from "sharp";
import { z } from "zod";

// Fases 13 a 16: local image operations on raw RGBA pixels (sharp, no
// network). Masks are hard (0 or 255), so pixels outside a mask are left
// byte for byte as they were, and results are encoded as lossless PNG.

export type RawImage = { data: Buffer; width: number; height: number };

export async function decodeImage(bytes: Uint8Array): Promise<RawImage> {
  const { data, info } = await sharp(bytes)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

export const encodePng = (image: RawImage) =>
  sharp(image.data, {
    raw: { width: image.width, height: image.height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

// Shapes in fractions of the image (0..1), so a mask fits any size.
export const MaskShapeSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rect"),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().positive().max(1),
    height: z.number().positive().max(1),
  }),
  z.object({
    type: z.literal("ellipse"),
    cx: z.number().min(0).max(1),
    cy: z.number().min(0).max(1),
    rx: z.number().positive().max(1),
    ry: z.number().positive().max(1),
  }),
  z.object({
    type: z.literal("polygon"),
    points: z
      .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
      .min(3)
      .max(200),
  }),
]);
export type MaskShape = z.infer<typeof MaskShapeSchema>;

export async function rasterMask(
  shapes: readonly MaskShape[],
  width: number,
  height: number,
  options: { invert?: boolean } = {},
): Promise<Uint8Array> {
  const body = shapes
    .map((shape) =>
      shape.type === "rect"
        ? `<rect x="${shape.x * width}" y="${shape.y * height}" width="${shape.width * width}" height="${shape.height * height}"/>`
        : shape.type === "ellipse"
          ? `<ellipse cx="${shape.cx * width}" cy="${shape.cy * height}" rx="${shape.rx * width}" ry="${shape.ry * height}"/>`
          : `<polygon points="${shape.points.map(([x, y]) => `${x * width},${y * height}`).join(" ")}"/>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#000"/><g fill="#fff" shape-rendering="crispEdges">${body}</g></svg>`;
  const { data } = await sharp(Buffer.from(svg))
    .resize(width, height, { fit: "fill" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i += 1) {
    const on = data[i]! >= 128;
    mask[i] = (options.invert ? !on : on) ? 255 : 0;
  }
  return mask;
}

export const MaskOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("fill"),
    colour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
  z.object({ type: z.literal("blur"), sigma: z.number().min(0.3).max(100) }),
  z.object({ type: z.literal("desaturate") }),
  z.object({ type: z.literal("brighten"), amount: z.number().min(-1).max(1) }),
]);
export type MaskOperation = z.infer<typeof MaskOperationSchema>;

const hex = (colour: string) =>
  [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];

const clamp = (value: number) => Math.max(0, Math.min(255, Math.round(value)));

export async function applyMasked(
  image: RawImage,
  mask: Uint8Array,
  operation: MaskOperation,
): Promise<RawImage> {
  let edited: Buffer;
  if (operation.type === "blur")
    edited = await sharp(image.data, {
      raw: { width: image.width, height: image.height, channels: 4 },
    })
      .blur(operation.sigma)
      .raw()
      .toBuffer();
  else {
    edited = Buffer.from(image.data);
    const [r, g, b] =
      operation.type === "fill" ? hex(operation.colour) : [0, 0, 0];
    for (let p = 0; p < mask.length; p += 1) {
      if (mask[p] !== 255) continue;
      const i = p * 4;
      if (operation.type === "fill") {
        edited[i] = r;
        edited[i + 1] = g;
        edited[i + 2] = b;
        edited[i + 3] = 255;
      } else if (operation.type === "desaturate") {
        const grey = clamp(
          0.2126 * edited[i]! +
            0.7152 * edited[i + 1]! +
            0.0722 * edited[i + 2]!,
        );
        edited[i] = edited[i + 1] = edited[i + 2] = grey;
      } else {
        for (let c = 0; c < 3; c += 1)
          edited[i + c] = clamp(edited[i + c]! + operation.amount * 255);
      }
    }
  }
  const out = Buffer.from(image.data);
  for (let p = 0; p < mask.length; p += 1)
    if (mask[p] === 255) edited.copy(out, p * 4, p * 4, p * 4 + 4);
  return { ...image, data: out };
}

export const AdjustmentsSchema = z
  .object({
    brightness: z.number().min(-1).max(1).default(0),
    contrast: z.number().min(-1).max(1).default(0),
    saturation: z.number().min(-1).max(1).default(0),
    warmth: z.number().min(-1).max(1).default(0),
  })
  .strict();
export type Adjustments = z.infer<typeof AdjustmentsSchema>;

export function adjust(image: RawImage, input: Partial<Adjustments>): RawImage {
  const a = AdjustmentsSchema.parse(input);
  const out = Buffer.from(image.data);
  const contrast = 1 + a.contrast;
  for (let i = 0; i < out.length; i += 4) {
    let r = out[i]!;
    let g = out[i + 1]!;
    let b = out[i + 2]!;
    r += a.brightness * 255;
    g += a.brightness * 255;
    b += a.brightness * 255;
    r = (r - 128) * contrast + 128;
    g = (g - 128) * contrast + 128;
    b = (b - 128) * contrast + 128;
    const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = grey + (r - grey) * (1 + a.saturation);
    g = grey + (g - grey) * (1 + a.saturation);
    b = grey + (b - grey) * (1 + a.saturation);
    r += a.warmth * 30;
    b -= a.warmth * 30;
    out[i] = clamp(r);
    out[i + 1] = clamp(g);
    out[i + 2] = clamp(b);
  }
  return { ...image, data: out };
}

// Fase 15: the product area. Transparent PNGs use their alpha; otherwise
// the background is taken from the corners and everything clearly
// different from it is the product.
export function autoProductMask(image: RawImage, tolerance = 40): Uint8Array {
  const mask = new Uint8Array(image.width * image.height);
  let hasAlpha = false;
  for (let p = 0; p < mask.length; p += 1)
    if (image.data[p * 4 + 3]! < 250) {
      hasAlpha = true;
      break;
    }
  if (hasAlpha) {
    for (let p = 0; p < mask.length; p += 1)
      mask[p] = image.data[p * 4 + 3]! >= 128 ? 255 : 0;
    return mask;
  }
  const corner = (x: number, y: number) => {
    const i = (y * image.width + x) * 4;
    return [image.data[i]!, image.data[i + 1]!, image.data[i + 2]!];
  };
  const corners = [
    corner(0, 0),
    corner(image.width - 1, 0),
    corner(0, image.height - 1),
    corner(image.width - 1, image.height - 1),
  ];
  const bg = [0, 1, 2].map(
    (c) => corners.reduce((sum, v) => sum + v[c]!, 0) / 4,
  );
  for (let p = 0; p < mask.length; p += 1) {
    const i = p * 4;
    const distance = Math.hypot(
      image.data[i]! - bg[0]!,
      image.data[i + 1]! - bg[1]!,
      image.data[i + 2]! - bg[2]!,
    );
    mask[p] = distance > tolerance ? 255 : 0;
  }
  return mask;
}

export const maskCoverage = (mask: Uint8Array) =>
  mask.reduce((n, v) => n + (v === 255 ? 1 : 0), 0) / mask.length;

// Hash of the pixels inside a mask, with their positions.
export function regionHash(image: RawImage, mask: Uint8Array) {
  const hash = createHash("sha256");
  const position = Buffer.alloc(4);
  for (let p = 0; p < mask.length; p += 1) {
    if (mask[p] !== 255) continue;
    position.writeUInt32LE(p);
    hash.update(position);
    hash.update(image.data.subarray(p * 4, p * 4 + 4));
  }
  return hash.digest("hex");
}

export async function replaceBackground(
  image: RawImage,
  productMask: Uint8Array,
  background: { colour: string } | { image: Uint8Array },
): Promise<RawImage> {
  let fill: Buffer;
  if ("colour" in background) {
    const [r, g, b] = hex(background.colour);
    fill = Buffer.alloc(image.data.length);
    for (let i = 0; i < fill.length; i += 4) {
      fill[i] = r;
      fill[i + 1] = g;
      fill[i + 2] = b;
      fill[i + 3] = 255;
    }
  } else
    fill = await sharp(background.image)
      .resize(image.width, image.height, { fit: "cover" })
      .ensureAlpha()
      .raw()
      .toBuffer();
  const out = Buffer.from(image.data);
  for (let p = 0; p < productMask.length; p += 1)
    if (productMask[p] !== 255) fill.copy(out, p * 4, p * 4, p * 4 + 4);
  return { ...image, data: out };
}

// Fase 16: place a garment cut-out on a person photo inside a target box.
// The garment is scaled to the box; the stretch between its own aspect
// ratio and the box is the deformation, flagged for review above 12%.
export const TRYON_DEFORMATION_LIMIT = 0.12;

export async function placeGarment(
  person: RawImage,
  garmentBytes: Uint8Array,
  box: { x: number; y: number; width: number; height: number },
) {
  const garment = await decodeImage(garmentBytes);
  const target = {
    left: Math.round(box.x * person.width),
    top: Math.round(box.y * person.height),
    width: Math.max(1, Math.round(box.width * person.width)),
    height: Math.max(1, Math.round(box.height * person.height)),
  };
  const scaleX = target.width / garment.width;
  const scaleY = target.height / garment.height;
  const deformation = Math.abs(scaleX / scaleY - 1);
  const placed = await sharp(garment.data, {
    raw: { width: garment.width, height: garment.height, channels: 4 },
  })
    .resize(target.width, target.height, { fit: "fill" })
    .png()
    .toBuffer();
  const composed = await sharp(person.data, {
    raw: { width: person.width, height: person.height, channels: 4 },
  })
    .composite([{ input: placed, left: target.left, top: target.top }])
    .raw()
    .toBuffer();
  return {
    image: { ...person, data: composed },
    deformation,
    needsReview: deformation > TRYON_DEFORMATION_LIMIT,
    notes: [
      ...(deformation > TRYON_DEFORMATION_LIMIT
        ? [
            `The garment is stretched by ${Math.round(deformation * 100)}%. Check its proportions before use.`,
          ]
        : []),
      "Placement only: the garment does not follow the body's pose or folds.",
    ],
  };
}
