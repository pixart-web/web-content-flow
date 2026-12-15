import "server-only";

import { docxToText } from "./docx";
import { pdfToText } from "./pdf";

export const EXTRACT_MAX_BYTES = 25_000_000;

/** Plain text from a PDF or DOCX file, recognised by its content, not its
 * name. Runs on this computer; nothing is uploaded anywhere. */
export function extractDocumentText(bytes: Buffer): {
  text: string;
  format: "pdf" | "docx";
} {
  if (bytes.length > EXTRACT_MAX_BYTES)
    throw new Error("Files are limited to 25 MB.");
  if (bytes.subarray(0, 1024).toString("latin1").includes("%PDF-"))
    return { text: pdfToText(bytes), format: "pdf" };
  if (bytes.readUInt32LE(0) === 0x04034b50)
    return { text: docxToText(bytes), format: "docx" };
  throw new Error("Choose a PDF or a Word (.docx) file.");
}
