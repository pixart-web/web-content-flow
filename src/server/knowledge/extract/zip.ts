import { inflateRawSync } from "node:zlib";

// Minimal ZIP reader (stored and deflate entries) for DOCX. Reads the
// central directory, so data descriptors and streamed archives work. No
// ZIP64, no encryption: DOCX files from Word, Pages and LibreOffice fit.

export class ZipError extends Error {}

const MAX_ENTRY_BYTES = 50_000_000;

export function readZipEntry(archive: Buffer, name: string): Buffer | null {
  // End of central directory: the last 22 bytes plus an optional comment.
  let eocd = -1;
  for (
    let offset = archive.length - 22;
    offset >= Math.max(0, archive.length - 22 - 65_535);
    offset -= 1
  )
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      eocd = offset;
      break;
    }
  if (eocd < 0) throw new ZipError("Not a ZIP archive.");
  const entries = archive.readUInt16LE(eocd + 10);
  let pointer = archive.readUInt32LE(eocd + 16);
  for (let index = 0; index < entries; index += 1) {
    if (
      pointer + 46 > archive.length ||
      archive.readUInt32LE(pointer) !== 0x02014b50
    )
      throw new ZipError("The ZIP directory is damaged.");
    const method = archive.readUInt16LE(pointer + 10);
    const compressedSize = archive.readUInt32LE(pointer + 20);
    const size = archive.readUInt32LE(pointer + 24);
    const nameLength = archive.readUInt16LE(pointer + 28);
    const extraLength = archive.readUInt16LE(pointer + 30);
    const commentLength = archive.readUInt16LE(pointer + 32);
    const localOffset = archive.readUInt32LE(pointer + 42);
    const entryName = archive
      .subarray(pointer + 46, pointer + 46 + nameLength)
      .toString("utf8");
    pointer += 46 + nameLength + extraLength + commentLength;
    if (entryName !== name) continue;
    if (size > MAX_ENTRY_BYTES)
      throw new ZipError("The document is too large.");
    if (archive.readUInt32LE(localOffset) !== 0x04034b50)
      throw new ZipError("The ZIP entry is damaged.");
    const dataStart =
      localOffset +
      30 +
      archive.readUInt16LE(localOffset + 26) +
      archive.readUInt16LE(localOffset + 28);
    const data = archive.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) return Buffer.from(data);
    if (method === 8)
      return inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
    throw new ZipError("This ZIP compression method is not supported.");
  }
  return null;
}
