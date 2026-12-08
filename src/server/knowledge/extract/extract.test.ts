import { crc32, deflateRawSync, deflateSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { docxToText } from "./docx";
import { pdfToText } from "./pdf";

function zip(files: Record<string, string>) {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8");
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + packed.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

function pdf(objects: (string | { dict: string; stream: Buffer })[]) {
  const parts: Buffer[] = [Buffer.from("%PDF-1.7\n%\xe2\xe3\n", "latin1")];
  let length = parts[0]!.length;
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(length);
    const body =
      typeof object === "string"
        ? Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`, "latin1")
        : Buffer.concat([
            Buffer.from(
              `${index + 1} 0 obj\n${object.dict.replace(">>", ` /Length ${object.stream.length} >>`)}\nstream\n`,
              "latin1",
            ),
            object.stream,
            Buffer.from("\nendstream\nendobj\n", "latin1"),
          ]);
    parts.push(body);
    length += body.length;
  });
  parts.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
        .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
        .join(
          "",
        )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`,
      "latin1",
    ),
  );
  return Buffer.concat(parts);
}

describe("DOCX text", () => {
  it("reads paragraphs, tabs, breaks and tables, skipping deletions and field codes", () => {
    const document = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>
      <w:p><w:r><w:t>Caf&#233; &amp; shoes</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve"> walk</w:t></w:r></w:p>
      <w:p><w:r><w:instrText>HYPERLINK "x"</w:instrText><w:t>Line one</w:t><w:br/><w:t>Line two</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p>
      <w:tbl><w:tr><w:tc><w:p><w:r><w:t>Size</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Price</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
    </w:body></w:document>`;
    const text = docxToText(
      zip({ "[Content_Types].xml": "<x/>", "word/document.xml": document }),
    );
    expect(text).toBe("Café & shoes\t walk\nLine one\nLine two\nSize | Price");
  });

  it("rejects files that are not Word documents", () => {
    expect(() => docxToText(Buffer.from("hello"))).toThrow(/Not a ZIP/);
    expect(() => docxToText(zip({ "a.txt": "x" }))).toThrow(
      /not a Word document/,
    );
  });
});

describe("PDF text", () => {
  it("reads WinAnsi text from an uncompressed page", () => {
    const content = Buffer.from(
      "BT /F1 12 Tf 72 720 Td (Hello \\(PDF\\) world \\223quoted\\224) Tj 0 -14 Td (Second line of text here) Tj ET",
      "latin1",
    );
    const file = pdf([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
      { dict: "<< >>", stream: content },
    ]);
    expect(pdfToText(file)).toBe(
      "Hello (PDF) world “quoted”\nSecond line of text here",
    );
  });

  it("maps compressed two-byte text through a ToUnicode CMap, pages in order", () => {
    const cmap = Buffer.from(
      "/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <0053> <0002> <00E3> endbfchar 1 beginbfrange <0010> <0012> <0061> endbfrange endcmap",
      "latin1",
    );
    const page = (text: string) =>
      deflateSync(
        Buffer.from(`BT /C0 10 Tf 1 0 0 1 50 700 Tm ${text} ET`, "latin1"),
      );
    const file = pdf([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [4 0 R 3 0 R] /Count 2 >>",
      "<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>",
      "<< /Type /Page /Parent 2 0 R /Contents 7 0 R >>",
      "<< /Type /Font /Subtype /Type0 /BaseFont /X /ToUnicode 8 0 R >>",
      {
        dict: "<< /Filter /FlateDecode >>",
        stream: page(
          "[<0001> -50 <0010> -400 <00110012>] TJ (ignored-bytes-are-unmapped) Tj",
        ),
      },
      {
        dict: "<< /Filter /FlateDecode >>",
        stream: page(
          "<0001000200010001000100010001000100010001000100010001000100010001> Tj",
        ),
      },
      { dict: "<< /Filter /FlateDecode >>", stream: deflateSync(cmap) },
    ]);
    // Resources live on the parent Pages node in many files.
    const withResources = Buffer.from(
      file
        .toString("latin1")
        .replace(
          "<< /Type /Pages /Kids [4 0 R 3 0 R] /Count 2 >>",
          "<< /Type /Pages /Kids [4 0 R 3 0 R] /Count 2 /Resources << /Font << /C0 5 0 R >> >> >>",
        ),
      "latin1",
    );
    // Offsets shift after the edit; extraction does not rely on the xref.
    expect(pdfToText(withResources).split("\n\n")).toEqual([
      "SãSSSSSSSSSSSSSS",
      "Sa bc",
    ]);
  });

  it("explains scans and encrypted files", () => {
    const empty = pdf([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R >>",
    ]);
    expect(() => pdfToText(empty)).toThrow(/may be a scan/);
    expect(() => pdfToText(Buffer.from("hello"))).toThrow(/not a PDF/);
    const locked = Buffer.concat([
      empty,
      Buffer.from("trailer << /Encrypt 9 0 R >>", "latin1"),
    ]);
    expect(() => pdfToText(locked)).toThrow(/password/);
  });
});
