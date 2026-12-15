import { readZipEntry, ZipError } from "./zip";

// DOCX text: word/document.xml paragraphs, tabs and line breaks. Tables
// become one line per row, cells separated by " | ".

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decodeXml(value: string) {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,
    (match, entity: string) => {
      if (entity[0] === "#") {
        const code =
          entity[1]?.toLowerCase() === "x"
            ? parseInt(entity.slice(2), 16)
            : parseInt(entity.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000
          ? String.fromCodePoint(code)
          : "";
      }
      return XML_ENTITIES[entity.toLowerCase()] ?? match;
    },
  );
}

export function docxToText(archive: Buffer): string {
  let xml: Buffer | null;
  try {
    xml = readZipEntry(archive, "word/document.xml");
  } catch (error) {
    throw new Error(
      error instanceof ZipError ? error.message : "The file could not be read.",
    );
  }
  if (!xml) throw new Error("This is not a Word document (.docx).");
  // Only text runs count: field codes (w:instrText) and deleted revisions
  // are not part of what the reader sees.
  const body = xml.toString("utf8").replace(/<w:del\b[\s\S]*?<\/w:del>/g, "");
  const token =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:(?:br|cr)\b[^>]*\/>|<\/w:p>|<\/w:tc>|<\/w:tr>/g;
  let text = "";
  for (const match of body.matchAll(token)) {
    const tag = match[0];
    if (match[1] !== undefined) text += match[1];
    else if (tag === "<w:tab/>") text += "\t";
    else if (tag.startsWith("<w:br") || tag.startsWith("<w:cr")) text += "\n";
    else if (tag === "</w:p>") text += "\n";
    else if (tag === "</w:tc>") text += " | ";
    else if (tag === "</w:tr>") text += "\n";
  }
  return decodeXml(text)
    .replace(/\n \| /g, " | ")
    .replace(/ \| \n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
