import sharp from "sharp";

// Dominant colours of an image, quantised to 32 levels per channel.
export async function dominantColours(bytes: Uint8Array, top = 8) {
  const { data, info } = await sharp(bytes)
    .resize(96, 96, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const counts = new Map<string, number>();
  for (let i = 0; i < data.length; i += info.channels) {
    const key = [0, 1, 2]
      .map((c) => Math.min(255, Math.round(data[i + c]! / 32) * 32))
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const total = info.width * info.height;
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([key, n]) => ({ hex: `#${key.toUpperCase()}`, share: n / total }));
}
