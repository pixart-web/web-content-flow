import { inflateSync } from "node:zlib";

// PDF text extraction without dependencies, for knowledge documents. It
// covers PDFs made by word processors and design tools: objects and object
// streams, FlateDecode, fonts with ToUnicode maps, WinAnsi text, pages in
// order. Scanned PDFs (images only) and encrypted PDFs have no text to give.

const MAX_STREAM_BYTES = 50_000_000;

type PdfObject = { dict: string; stream: Buffer | null };

function inflate(data: Buffer) {
  try {
    return inflateSync(data, { maxOutputLength: MAX_STREAM_BYTES });
  } catch {
    // Some writers leave trailing bytes; zlib's "finishFlush" recovers them.
    try {
      return inflateSync(data, {
        finishFlush: 2,
        maxOutputLength: MAX_STREAM_BYTES,
      });
    } catch {
      return null;
    }
  }
}

function streamOf(dict: string, raw: Buffer): Buffer | null {
  // One name (/Filter /FlateDecode) or an array of names.
  const value = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(dict)?.[1] ?? "";
  const filters = value.match(/\/\w+/g) ?? [];
  if (!filters.length) return raw;
  if (filters.length === 1 && filters[0] === "/FlateDecode")
    return inflate(raw);
  return null; // DCT images, LZW and others carry no text we read.
}

/** Every "n g obj … endobj" in the file, plus objects inside object streams. */
function readObjects(file: Buffer): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>();
  const text = file.toString("latin1");
  const header = /(\d+)\s+(\d+)\s+obj\b/g;
  let match: RegExpExecArray | null;
  while ((match = header.exec(text))) {
    const number = Number(match[1]);
    const bodyStart = match.index + match[0].length;
    const end = text.indexOf("endobj", bodyStart);
    if (end < 0) break;
    let body = text.slice(bodyStart, end);
    let stream: Buffer | null = null;
    const streamAt = body.search(/\bstream\r?\n/);
    if (streamAt >= 0) {
      const dict = body.slice(0, streamAt);
      const dataStart =
        bodyStart + streamAt + (body[streamAt + 6] === "\r" ? 8 : 7);
      const length = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
      let dataEnd = length ? dataStart + Number(length[1]) : -1;
      if (dataEnd < dataStart || dataEnd > end)
        dataEnd = text.lastIndexOf("endstream", end);
      const raw = file.subarray(dataStart, Math.max(dataStart, dataEnd));
      stream = streamOf(dict, raw);
      body = dict;
    }
    objects.set(number, { dict: body, stream });
    header.lastIndex = end + 6;
  }
  // Object streams (PDF 1.5+) hold dictionaries such as fonts and pages.
  for (const object of [...objects.values()]) {
    if (!/\/Type\s*\/ObjStm\b/.test(object.dict) || !object.stream) continue;
    const count = Number(/\/N\s+(\d+)/.exec(object.dict)?.[1] ?? 0);
    const first = Number(/\/First\s+(\d+)/.exec(object.dict)?.[1] ?? 0);
    const content = object.stream.toString("latin1");
    const pairs = content.slice(0, first).trim().split(/\s+/).map(Number);
    for (let index = 0; index < count; index += 1) {
      const number = pairs[index * 2];
      const offset = pairs[index * 2 + 1];
      const next = pairs[index * 2 + 3];
      if (number === undefined || offset === undefined) continue;
      if (objects.has(number)) continue;
      const dict = content.slice(
        first + offset,
        next === undefined ? undefined : first + next,
      );
      objects.set(number, { dict, stream: null });
    }
  }
  return objects;
}

const ref = (value: string | undefined) => {
  // Only a value that is itself a reference: "5 0 R", not "<< /F 5 0 R >>".
  const match = value ? /^\s*(\d+)\s+\d+\s+R\b/.exec(value) : null;
  return match ? Number(match[1]) : null;
};

/** The value of a key in a dictionary: a reference, a name, or a nested
 * dictionary / array (balanced). */
function entry(dict: string, key: string): string | undefined {
  const at = new RegExp(`/${key}(?![\\w])\\s*`).exec(dict);
  if (!at) return undefined;
  const start = at.index + at[0].length;
  const rest = dict.slice(start);
  if (rest.startsWith("<<") || rest.startsWith("[")) {
    const open = rest.startsWith("<<") ? "<<" : "[";
    const close = open === "<<" ? ">>" : "]";
    let depth = 0;
    for (let index = 0; index < rest.length; index += 1) {
      if (rest.startsWith(open, index)) {
        depth += 1;
        index += open.length - 1;
      } else if (rest.startsWith(close, index)) {
        depth -= 1;
        if (depth === 0) return rest.slice(0, index + close.length);
        index += close.length - 1;
      }
    }
    return rest;
  }
  return /^(\d+\s+\d+\s+R|\/[^\s/<>[\]()]+|[^\s/<>[\]]+)/.exec(rest)?.[1];
}

function resolveDict(objects: Map<number, PdfObject>, value?: string) {
  const id = ref(value);
  return id !== null ? (objects.get(id)?.dict ?? "") : (value ?? "");
}

type CMap = { map: Map<number, string>; bytes: 1 | 2 };

function utf16(hex: string) {
  const bytes = Buffer.from(hex.length % 2 ? `${hex}0` : hex, "hex");
  let out = "";
  for (let index = 0; index + 1 < bytes.length; index += 2)
    out += String.fromCharCode(bytes.readUInt16BE(index));
  return out;
}

function parseCMap(source: string): CMap {
  const map = new Map<number, string>();
  const codespace = /begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(source);
  const bytes: 1 | 2 = codespace && codespace[1]!.length <= 2 ? 1 : 2;
  for (const block of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const pair of block[1]!.matchAll(
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g,
    ))
      map.set(parseInt(pair[1]!, 16), utf16(pair[2]!));
  for (const block of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    const body = block[1]!;
    const range =
      /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<([0-9a-fA-F]*)>|\[([^\]]*)\])/g;
    for (const item of body.matchAll(range)) {
      const low = parseInt(item[1]!, 16);
      const high = Math.min(parseInt(item[2]!, 16), low + 65_535);
      if (item[4] !== undefined) {
        const base = utf16(item[4]);
        const lastCode = base.charCodeAt(base.length - 1);
        for (let code = low; code <= high; code += 1)
          map.set(
            code,
            base.slice(0, -1) + String.fromCharCode(lastCode + code - low),
          );
      } else if (item[5] !== undefined) {
        const values = [...item[5].matchAll(/<([0-9a-fA-F]*)>/g)].map((v) =>
          utf16(v[1]!),
        );
        values.forEach((value, index) => map.set(low + index, value));
      }
    }
  }
  return { map, bytes };
}

// Single-byte encodings: WinAnsi differs from Latin-1 in 0x80–0x9F; MacRoman
// differs in the whole upper half.
const WIN_ANSI_HIGH =
  "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";
const MAC_ROMAN_HIGH =
  "ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ";

function baseTable(name: string | undefined): string[] {
  const table = Array.from({ length: 256 }, (_, code) =>
    String.fromCharCode(code),
  );
  if (name === "MacRomanEncoding")
    for (let code = 0x80; code <= 0xff; code += 1)
      table[code] = MAC_ROMAN_HIGH[code - 0x80]!;
  else
    for (let code = 0x80; code <= 0x9f; code += 1)
      table[code] = WIN_ANSI_HIGH[code - 0x80]!;
  return table;
}

// Glyph names used in /Differences, for Latin text (Adobe Glyph List subset).
const GLYPHS: Record<string, string> = {
  space: " ",
  exclam: "!",
  quotedbl: '"',
  numbersign: "#",
  dollar: "$",
  percent: "%",
  ampersand: "&",
  quotesingle: "'",
  quoteright: "’",
  parenleft: "(",
  parenright: ")",
  asterisk: "*",
  plus: "+",
  comma: ",",
  hyphen: "-",
  period: ".",
  slash: "/",
  zero: "0",
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  colon: ":",
  semicolon: ";",
  less: "<",
  equal: "=",
  greater: ">",
  question: "?",
  at: "@",
  bracketleft: "[",
  backslash: "\\",
  bracketright: "]",
  underscore: "_",
  quoteleft: "‘",
  braceleft: "{",
  bar: "|",
  braceright: "}",
  asciitilde: "~",
  bullet: "•",
  endash: "–",
  emdash: "—",
  quotedblleft: "“",
  quotedblright: "”",
  quotesinglbase: "‚",
  quotedblbase: "„",
  ellipsis: "…",
  guillemotleft: "«",
  guillemotright: "»",
  guilsinglleft: "‹",
  guilsinglright: "›",
  fi: "fi",
  fl: "fl",
  ff: "ff",
  ffi: "ffi",
  ffl: "ffl",
  Euro: "€",
  copyright: "©",
  registered: "®",
  trademark: "™",
  degree: "°",
  section: "§",
  paragraph: "¶",
  periodcentered: "·",
  exclamdown: "¡",
  questiondown: "¿",
  sterling: "£",
  yen: "¥",
  cent: "¢",
  ordfeminine: "ª",
  ordmasculine: "º",
  minus: "−",
  multiply: "×",
  divide: "÷",
  nbspace: " ",
  dotlessi: "ı",
  Idotaccent: "İ",
  germandbls: "ß",
  AE: "Æ",
  ae: "æ",
  OE: "Œ",
  oe: "œ",
  Oslash: "Ø",
  oslash: "ø",
  Lslash: "Ł",
  lslash: "ł",
  Eth: "Ð",
  eth: "ð",
  Thorn: "Þ",
  thorn: "þ",
};
const ACCENTS: Record<string, string> = {
  acute: "́",
  grave: "̀",
  circumflex: "̂",
  tilde: "̃",
  dieresis: "̈",
  ring: "̊",
  cedilla: "̧",
  caron: "̌",
  breve: "̆",
  macron: "̄",
  ogonek: "̨",
  dotaccent: "̇",
  hungarumlaut: "̋",
  commaaccent: "̦",
};

export function glyphToText(name: string): string {
  if (GLYPHS[name]) return GLYPHS[name];
  if (/^[A-Za-z]$/.test(name)) return name;
  const uni =
    /^uni([0-9A-Fa-f]{4})$/.exec(name) ?? /^u([0-9A-Fa-f]{4,6})$/.exec(name);
  if (uni) return String.fromCodePoint(parseInt(uni[1]!, 16));
  // eacute, Scedilla, gbreve…: a letter and an accent name.
  const accented = /^([A-Za-z])([a-z]+)$/.exec(name);
  if (accented && ACCENTS[accented[2]!])
    return `${accented[1]}${ACCENTS[accented[2]!]}`.normalize("NFC");
  const base = name.split(/[._]/)[0]!;
  return base !== name ? glyphToText(base) : "";
}

type Font = {
  cmap?: CMap | undefined;
  table: string[];
  widths: Map<number, number>;
  missingWidth: number;
};

function readFont(objects: Map<number, PdfObject>, dict: string): Font {
  const toUnicode = ref(entry(dict, "ToUnicode"));
  let cmap: CMap | undefined;
  const stream = toUnicode !== null ? objects.get(toUnicode)?.stream : null;
  if (stream) cmap = parseCMap(stream.toString("latin1"));
  const encodingValue = entry(dict, "Encoding");
  const encoding = resolveDict(objects, encodingValue);
  const baseName =
    /^\/(\w+)/.exec(encoding)?.[1] ??
    /\/BaseEncoding\s*\/(\w+)/.exec(encoding)?.[1];
  const table = baseTable(baseName);
  const differences = entry(encoding, "Differences");
  if (differences) {
    let code = 0;
    for (const token of differences.matchAll(/(\d+)|\/([^\s/[\]]+)/g)) {
      if (token[1] !== undefined) code = Number(token[1]);
      else if (code < 256) {
        const text = glyphToText(token[2]!);
        if (text) table[code] = text;
        code += 1;
      }
    }
  }
  const widths = new Map<number, number>();
  const firstChar = Number(entry(dict, "FirstChar") ?? 0);
  const list = resolveDict(objects, entry(dict, "Widths"));
  [...list.matchAll(/-?\d*\.?\d+/g)].forEach((value, index) =>
    widths.set(firstChar + index, Number(value[0])),
  );
  const descriptor = resolveDict(objects, entry(dict, "FontDescriptor"));
  const missingWidth = Number(entry(descriptor, "MissingWidth") ?? 0) || 500;
  return { cmap, table, widths, missingWidth };
}

function decodeBytes(bytes: number[], font: Font | undefined) {
  if (font?.cmap) {
    let out = "";
    const step = font.cmap.bytes;
    for (let index = 0; index < bytes.length; index += step) {
      const code =
        step === 2
          ? (bytes[index]! << 8) | (bytes[index + 1] ?? 0)
          : bytes[index]!;
      out += font.cmap.map.get(code) ?? "";
    }
    return out;
  }
  const table = font?.table ?? baseTable(undefined);
  return bytes.map((byte) => table[byte] ?? "").join("");
}

/** Width of a string in text space units (1000 = 1 em). */
function widthOf(bytes: number[], font: Font | undefined) {
  if (!font) return bytes.length * 500;
  const step = font.cmap?.bytes ?? 1;
  let total = 0;
  for (let index = 0; index < bytes.length; index += step) {
    const code =
      step === 2
        ? (bytes[index]! << 8) | (bytes[index + 1] ?? 0)
        : bytes[index]!;
    total += font.widths.get(code) ?? font.missingWidth;
  }
  return total;
}

function literalBytes(source: string, start: number) {
  // The bytes of "( … )" starting after "(", and the index after ")".
  const bytes: number[] = [];
  let depth = 1;
  let index = start;
  const escapes: Record<string, number> = {
    n: 10,
    r: 13,
    t: 9,
    b: 8,
    f: 12,
    "(": 40,
    ")": 41,
    "\\": 92,
  };
  while (index < source.length) {
    const char = source[index]!;
    if (char === "\\") {
      const next = source[index + 1] ?? "";
      if (next in escapes) {
        bytes.push(escapes[next]!);
        index += 2;
      } else if (/[0-7]/.test(next)) {
        const octal = /^[0-7]{1,3}/.exec(source.slice(index + 1))![0];
        bytes.push(parseInt(octal, 8) & 0xff);
        index += 1 + octal.length;
      } else if (next === "\r" || next === "\n") {
        index += next === "\r" && source[index + 2] === "\n" ? 3 : 2;
      } else {
        index += 1;
      }
      continue;
    }
    if (char === "(") depth += 1;
    if (char === ")") {
      depth -= 1;
      if (depth === 0) return { bytes, end: index + 1 };
    }
    bytes.push(char.charCodeAt(0) & 0xff);
    index += 1;
  }
  return { bytes, end: index };
}

const hexBytes = (hex: string) => {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  return [...Buffer.from(clean.length % 2 ? `${clean}0` : clean, "hex")];
};

type Token =
  | { kind: "num"; value: number }
  | { kind: "name"; value: string }
  | { kind: "str"; bytes: number[] }
  | { kind: "arr"; items: ({ bytes: number[] } | { adjust: number })[] };

/** Text from one content stream. Lines break where the text moves down;
 * words on a line are joined with a space when there is a visible gap. */
function contentText(source: string, fonts: Map<string, Font>) {
  let out = "";
  let font: Font | undefined;
  let size = 12;
  let leading = 0;
  // Text matrix (a b c d e f) and the line matrix.
  let tm = [1, 0, 0, 1, 0, 0];
  let lm = [1, 0, 0, 1, 0, 0];
  let lastY: number | null = null;
  let lastEndX: number | null = null;
  const operands: Token[] = [];

  const scale = () => Math.hypot(tm[2]!, tm[3]!) || 1;
  const moveTo = (matrix: number[]) => {
    tm = matrix;
    lm = [...matrix];
  };
  const show = (bytes: number[]) => {
    const fontSize = size * scale();
    const x = tm[4]!;
    const y = tm[5]!;
    if (lastY !== null && Math.abs(y - lastY) > fontSize * 0.5) {
      out += "\n";
    } else if (
      lastEndX !== null &&
      x - lastEndX > fontSize * 0.15 &&
      !/\s$/.test(out)
    ) {
      out += " ";
    }
    out += decodeBytes(bytes, font);
    const advance = (widthOf(bytes, font) / 1000) * size * (tm[0] || 1);
    tm = [...tm.slice(0, 4), x + advance, y];
    lastY = y;
    lastEndX = x + advance;
  };

  let index = 0;
  while (index < source.length) {
    const char = source[index]!;
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (char === "%") {
      const newline = source.indexOf("\n", index);
      index = newline < 0 ? source.length : newline + 1;
      continue;
    }
    if (char === "(") {
      const literal = literalBytes(source, index + 1);
      operands.push({ kind: "str", bytes: literal.bytes });
      index = literal.end;
      continue;
    }
    if (char === "<" && source[index + 1] === "<") {
      // Inline dictionaries (marked content properties): skip.
      const end = source.indexOf(">>", index);
      index = end < 0 ? source.length : end + 2;
      continue;
    }
    if (char === "<") {
      const end = source.indexOf(">", index);
      operands.push({
        kind: "str",
        bytes: hexBytes(source.slice(index + 1, end < 0 ? undefined : end)),
      });
      index = end < 0 ? source.length : end + 1;
      continue;
    }
    if (char === "[") {
      const items: ({ bytes: number[] } | { adjust: number })[] = [];
      index += 1;
      while (index < source.length && source[index] !== "]") {
        const c = source[index]!;
        if (c === "(") {
          const literal = literalBytes(source, index + 1);
          items.push({ bytes: literal.bytes });
          index = literal.end;
        } else if (c === "<") {
          const end = source.indexOf(">", index);
          items.push({ bytes: hexBytes(source.slice(index + 1, end)) });
          index = end < 0 ? source.length : end + 1;
        } else {
          const number = /^-?\d*\.?\d+/.exec(source.slice(index, index + 32));
          if (number) {
            items.push({ adjust: Number(number[0]) });
            index += number[0].length;
          } else index += 1;
        }
      }
      operands.push({ kind: "arr", items });
      index += 1;
      continue;
    }
    if (char === "/") {
      const name = /^\/[^\s/<>[\]()%{}]*/.exec(
        source.slice(index, index + 128),
      )![0];
      operands.push({ kind: "name", value: name.slice(1) });
      index += name.length;
      continue;
    }
    const number = /^[-+]?\d*\.?\d+/.exec(source.slice(index, index + 32));
    if (number) {
      operands.push({ kind: "num", value: Number(number[0]) });
      index += number[0].length;
      continue;
    }
    const op = /^[A-Za-z'"*]+[0-9]?/.exec(source.slice(index, index + 8))?.[0];
    if (!op) {
      index += 1;
      continue;
    }
    index += op.length;
    const nums = operands
      .filter(
        (token): token is { kind: "num"; value: number } =>
          token.kind === "num",
      )
      .map((token) => token.value);
    const lastString = [...operands]
      .reverse()
      .find(
        (token): token is { kind: "str"; bytes: number[] } =>
          token.kind === "str",
      );
    switch (op) {
      case "BT":
        moveTo([1, 0, 0, 1, 0, 0]);
        lastEndX = null;
        break;
      case "Tf": {
        const name = operands.find(
          (token): token is { kind: "name"; value: string } =>
            token.kind === "name",
        );
        font = name ? fonts.get(name.value) : undefined;
        size = nums.at(-1) ?? size;
        break;
      }
      case "TL":
        leading = nums.at(-1) ?? leading;
        break;
      case "Tm":
        if (nums.length >= 6) moveTo(nums.slice(-6));
        break;
      case "Td":
      case "TD": {
        const [tx = 0, ty = 0] = nums.slice(-2);
        if (op === "TD") leading = -ty;
        moveTo([
          lm[0]!,
          lm[1]!,
          lm[2]!,
          lm[3]!,
          lm[4]! + tx * lm[0]! + ty * lm[2]!,
          lm[5]! + tx * lm[1]! + ty * lm[3]!,
        ]);
        break;
      }
      case "T*":
      case "'":
      case '"': {
        const step = leading || size * 1.2;
        moveTo([
          lm[0]!,
          lm[1]!,
          lm[2]!,
          lm[3]!,
          lm[4]! - step * lm[2]!,
          lm[5]! - step * lm[3]!,
        ]);
        if (op !== "T*" && lastString) show(lastString.bytes);
        break;
      }
      case "Tj":
        if (lastString) show(lastString.bytes);
        break;
      case "TJ": {
        const array = operands.find(
          (token): token is Extract<Token, { kind: "arr" }> =>
            token.kind === "arr",
        );
        for (const item of array?.items ?? []) {
          if ("bytes" in item) show(item.bytes);
          else {
            // Negative adjustments move right; a large one is a word gap.
            const shift = (-item.adjust / 1000) * size * (tm[0] || 1);
            tm = [...tm.slice(0, 4), tm[4]! + shift, tm[5]!];
          }
        }
        break;
      }
      case "BI": {
        const end = source.indexOf("EI", index);
        index = end < 0 ? source.length : end + 2;
        break;
      }
    }
    operands.length = 0;
  }
  return out;
}

function pageOrder(objects: Map<number, PdfObject>, file: string) {
  const rootRef =
    ref(/\/Root\s+(\d+\s+\d+\s+R)/.exec(file.slice(-4096))?.[1]) ??
    ref(
      [...objects.values()]
        .find((object) => /\/Type\s*\/XRef/.test(object.dict))
        ?.dict.match(/\/Root\s+(\d+\s+\d+\s+R)/)?.[1],
    ) ??
    [...objects.entries()].find(([, object]) =>
      /\/Type\s*\/Catalog\b/.test(object.dict),
    )?.[0] ??
    null;
  const pages: number[] = [];
  const visit = (id: number | null, depth: number) => {
    if (id === null || depth > 50) return;
    const dict = objects.get(id)?.dict ?? "";
    if (/\/Type\s*\/Page\b/.test(dict)) {
      pages.push(id);
      return;
    }
    const kids = entry(dict, "Kids") ?? "";
    for (const kid of kids.matchAll(/(\d+)\s+\d+\s+R/g))
      visit(Number(kid[1]), depth + 1);
  };
  if (rootRef !== null)
    visit(ref(entry(objects.get(rootRef)?.dict ?? "", "Pages")), 0);
  if (pages.length) return pages;
  // No usable page tree: fall back to file order.
  return [...objects.entries()]
    .filter(([, object]) => /\/Type\s*\/Page\b/.test(object.dict))
    .map(([id]) => id);
}

export function pdfToText(file: Buffer): string {
  if (!file.subarray(0, 1024).toString("latin1").includes("%PDF-"))
    throw new Error("This is not a PDF file.");
  const raw = file.toString("latin1");
  if (
    /\/Encrypt\s+\d+\s+\d+\s+R/.test(raw.slice(-8192)) ||
    /\/Encrypt\s*<</.test(raw)
  )
    throw new Error(
      "This PDF is password-protected. Export it again without a password.",
    );
  const objects = readObjects(file);
  const fontCache = new Map<number, Font>();
  const fontById = (id: number) => {
    if (!fontCache.has(id))
      fontCache.set(id, readFont(objects, objects.get(id)?.dict ?? ""));
    return fontCache.get(id)!;
  };
  const pages = pageOrder(objects, raw);
  const texts: string[] = [];
  for (const pageId of pages) {
    const page = objects.get(pageId)!;
    // Resources may be inherited from a parent Pages node.
    let resources = entry(page.dict, "Resources");
    let parent = ref(entry(page.dict, "Parent"));
    for (
      let depth = 0;
      !resources && parent !== null && depth < 20;
      depth += 1
    ) {
      const dict = objects.get(parent)?.dict ?? "";
      resources = entry(dict, "Resources");
      parent = ref(entry(dict, "Parent"));
    }
    const fontDict = resolveDict(
      objects,
      entry(resolveDict(objects, resources), "Font"),
    );
    const fonts = new Map<string, Font>();
    for (const font of fontDict.matchAll(
      /\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g,
    ))
      fonts.set(font[1]!, fontById(Number(font[2])));
    const contents = entry(page.dict, "Contents") ?? "";
    const streamIds = [...contents.matchAll(/(\d+)\s+\d+\s+R/g)].flatMap(
      (match) => {
        const id = Number(match[1]);
        const object = objects.get(id);
        // An indirect array of content streams.
        if (object && !object.stream && /^\s*\[/.test(object.dict))
          return [...object.dict.matchAll(/(\d+)\s+\d+\s+R/g)].map((m) =>
            Number(m[1]),
          );
        return [id];
      },
    );
    const source = streamIds
      .map((id) => objects.get(id)?.stream?.toString("latin1") ?? "")
      .join("\n");
    texts.push(contentText(source, fonts));
  }
  const text = texts
    .join("\n\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  if (text.replace(/\s/g, "").length < 20)
    throw new Error(
      "No text was found in this PDF. It may be a scan: export it from the original document, or paste the text.",
    );
  return text;
}
