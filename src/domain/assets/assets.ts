import { z } from "zod";

export const ASSET_KINDS = [
  "LOGO",
  "FONT",
  "IMAGE",
  "VIDEO",
  "AUDIO",
  "DOCUMENT",
  "OTHER",
] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const ASSET_KIND_LABELS: Record<AssetKind, string> = {
  LOGO: "Logos",
  FONT: "Typography",
  IMAGE: "Images",
  VIDEO: "Video",
  AUDIO: "Audio",
  DOCUMENT: "Documents",
  OTHER: "Other files",
};

/** Roles give a file a job in the brand kit. */
export const ASSET_ROLES: Partial<Record<AssetKind, Record<string, string>>> = {
  LOGO: {
    primary: "Primary logo",
    secondary: "Secondary logo",
    icon: "Icon / favicon",
    mono: "Single-colour logo",
  },
  FONT: { heading: "Heading font", body: "Body font", accent: "Accent font" },
  IMAGE: {
    hero: "Hero image",
    product: "Product photo",
    pattern: "Pattern",
    // Fase 16: try-on only uses material marked as authorised.
    "model-release": "Person photo (release on file)",
    garment: "Garment cut-out",
  },
};

export const MAX_ASSET_BYTES = 25 * 1024 * 1024;

type FileType = { extension: string; mimeType: string; kinds: AssetKind[] };

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((value, index) => bytes[offset + index] === value);

/** The real type of a file from its first bytes; the name is only a hint for
 * text formats (SVG). Unknown or executable content is refused. */
export function sniffFileType(
  bytes: Uint8Array,
  fileName: string,
): FileType | null {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47]))
    return {
      extension: "png",
      mimeType: "image/png",
      kinds: ["LOGO", "IMAGE"],
    };
  if (startsWith(bytes, [0xff, 0xd8, 0xff]))
    return {
      extension: "jpg",
      mimeType: "image/jpeg",
      kinds: ["IMAGE", "LOGO"],
    };
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38]))
    return { extension: "gif", mimeType: "image/gif", kinds: ["IMAGE"] };
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  )
    return {
      extension: "webp",
      mimeType: "image/webp",
      kinds: ["IMAGE", "LOGO"],
    };
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46]))
    return {
      extension: "pdf",
      mimeType: "application/pdf",
      kinds: ["DOCUMENT"],
    };
  if (startsWith(bytes, [0x77, 0x4f, 0x46, 0x32]))
    return { extension: "woff2", mimeType: "font/woff2", kinds: ["FONT"] };
  if (startsWith(bytes, [0x77, 0x4f, 0x46, 0x46]))
    return { extension: "woff", mimeType: "font/woff", kinds: ["FONT"] };
  if (
    startsWith(bytes, [0x00, 0x01, 0x00, 0x00]) ||
    startsWith(bytes, [0x74, 0x72, 0x75, 0x65])
  )
    return { extension: "ttf", mimeType: "font/ttf", kinds: ["FONT"] };
  if (startsWith(bytes, [0x4f, 0x54, 0x54, 0x4f]))
    return { extension: "otf", mimeType: "font/otf", kinds: ["FONT"] };
  if (
    startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4) &&
    (startsWith(bytes, [0x4d, 0x34, 0x41, 0x20], 8) || ext === "m4a")
  )
    return { extension: "m4a", mimeType: "audio/mp4", kinds: ["AUDIO"] };
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x41, 0x56, 0x45], 8)
  )
    return { extension: "wav", mimeType: "audio/wav", kinds: ["AUDIO"] };
  if (
    startsWith(bytes, [0x49, 0x44, 0x33]) ||
    (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0 && ext === "mp3")
  )
    return { extension: "mp3", mimeType: "audio/mpeg", kinds: ["AUDIO"] };
  if (startsWith(bytes, [0x4f, 0x67, 0x67, 0x53]))
    return { extension: "ogg", mimeType: "audio/ogg", kinds: ["AUDIO"] };
  if (startsWith(bytes, [0x66, 0x4c, 0x61, 0x43]))
    return { extension: "flac", mimeType: "audio/flac", kinds: ["AUDIO"] };
  if (startsWith(bytes, [0x66, 0x74, 0x79, 0x70], 4))
    return ext === "mov"
      ? { extension: "mov", mimeType: "video/quicktime", kinds: ["VIDEO"] }
      : { extension: "mp4", mimeType: "video/mp4", kinds: ["VIDEO"] };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && ext === "docx")
    return {
      extension: "docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      kinds: ["DOCUMENT"],
    };
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 512))
    .trimStart()
    .toLowerCase();
  if (ext === "svg" && (head.startsWith("<svg") || head.startsWith("<?xml")))
    return {
      extension: "svg",
      mimeType: "image/svg+xml",
      kinds: ["LOGO", "IMAGE"],
    };
  if ((ext === "txt" || ext === "md") && !bytes.slice(0, 512).includes(0))
    return {
      extension: ext,
      mimeType: ext === "md" ? "text/markdown" : "text/plain",
      kinds: ["DOCUMENT"],
    };
  return null;
}

export function defaultKind(type: FileType, requested?: string): AssetKind {
  const parsed = z.enum(ASSET_KINDS).safeParse(requested);
  if (
    parsed.success &&
    (type.kinds.includes(parsed.data) || parsed.data === "OTHER")
  )
    return parsed.data;
  return type.kinds[0] ?? "OTHER";
}

export function isImage(mimeType: string) {
  return mimeType.startsWith("image/");
}

export const AssetUpdateSchema = z.object({
  name: z.string().trim().min(1, "Give the file a name.").max(160),
  role: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value || null),
  altText: z
    .string()
    .trim()
    .max(250, "Keep ALT text under 250 characters.")
    .transform((value) => value || null),
  tags: z
    .string()
    .max(300)
    .transform((value) =>
      [...new Set(value.split(",").map((tag) => tag.trim().toLowerCase()))]
        .filter(Boolean)
        .slice(0, 12),
    ),
});

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
