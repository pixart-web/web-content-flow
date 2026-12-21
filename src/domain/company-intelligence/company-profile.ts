import { z } from "zod";

// Fase 06 (Company Intelligence): a company profile built from the client's
// own documents, where every fact points at the exact passage it came from.
// Facts are extracted, not invented: a statement is kept only when its
// quote is found, word for word, in the passage it cites. A candidate that
// cites the wrong passage is moved to the passage that holds the quote; one
// whose quote is in no passage of this project is dropped.

export const companyFactCategories = [
  "offering",
  "audience",
  "differentiator",
  "proof",
  "location",
  "contact",
  "values",
] as const;
export type CompanyFactCategory = (typeof companyFactCategories)[number];

export const FactSourceSchema = z
  .object({
    documentId: z.string().min(1),
    documentTitle: z.string(),
    chunkId: z.string().min(1),
    chunkOrdinal: z.number().int().nonnegative(),
    quote: z.string().min(1),
    // Offsets of the quote inside the passage text.
    start: z.number().int().nonnegative(),
    end: z.number().int().positive(),
  })
  .strict();
export type FactSource = z.infer<typeof FactSourceSchema>;

export const CompanyFactSchema = z
  .object({
    category: z.enum(companyFactCategories),
    statement: z.string().min(1),
    source: FactSourceSchema,
  })
  .strict();
export type CompanyFact = z.infer<typeof CompanyFactSchema>;

export type KnowledgePassage = Readonly<{
  id: string;
  documentId: string;
  documentTitle: string;
  ordinal: number;
  text: string;
}>;

export type FactCandidate = Readonly<{
  category: CompanyFactCategory;
  statement: string;
  quote: string;
  // The passage the extractor (or a model) says the quote is from.
  chunkId: string;
}>;

export type RejectedCandidate = Readonly<{
  candidate: FactCandidate;
  reason: "quote_not_found";
}>;

// Same text up to case, spacing and typographic quotes/dashes.
function normalizeWithMap(text: string) {
  let out = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let index = 0; index < text.length; index += 1) {
    let char = text[index]!;
    if (/[\u2018\u2019]/.test(char)) char = "'";
    else if (/[\u201C\u201D]/.test(char)) char = '"';
    else if (/[\u2013\u2014]/.test(char)) char = "-";
    if (/\s/.test(char)) {
      if (lastSpace) continue;
      out += " ";
      map.push(index);
      lastSpace = true;
      continue;
    }
    out += char.toLowerCase();
    map.push(index);
    lastSpace = false;
  }
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { text: out, map };
}

export function locateQuote(passage: string, quote: string) {
  const needle = normalizeWithMap(quote).text;
  if (needle.length < 3) return null;
  const hay = normalizeWithMap(passage);
  const at = hay.text.indexOf(needle);
  if (at < 0) return null;
  const start = hay.map[at]!;
  const end = hay.map[at + needle.length - 1]! + 1;
  return { start, end, quote: passage.slice(start, end) };
}

export function groundFacts(
  candidates: readonly FactCandidate[],
  passages: readonly KnowledgePassage[],
): { facts: CompanyFact[]; rejected: RejectedCandidate[] } {
  const byId = new Map(passages.map((passage) => [passage.id, passage]));
  const facts: CompanyFact[] = [];
  const rejected: RejectedCandidate[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const cited = byId.get(candidate.chunkId);
    const order = cited
      ? [cited, ...passages.filter((passage) => passage !== cited)]
      : passages;
    let placed = false;
    for (const passage of order) {
      const found = locateQuote(passage.text, candidate.quote);
      if (!found) continue;
      const key = `${candidate.category}|${normalizeWithMap(candidate.statement).text}`;
      if (!seen.has(key)) {
        seen.add(key);
        facts.push({
          category: candidate.category,
          statement: candidate.statement.trim(),
          source: {
            documentId: passage.documentId,
            documentTitle: passage.documentTitle,
            chunkId: passage.id,
            chunkOrdinal: passage.ordinal,
            quote: found.quote,
            start: found.start,
            end: found.end,
          },
        });
      }
      placed = true;
      break;
    }
    if (!placed) rejected.push({ candidate, reason: "quote_not_found" });
  }
  return { facts, rejected };
}

// Deterministic, local extractor: sentences that state something about the
// company, classified by cue words (English and Portuguese). Each candidate
// quotes its own sentence, so grounding always finds it.
const cues: Readonly<Record<CompanyFactCategory, RegExp>> = {
  offering:
    /\b(we (sell|offer|make|provide|design|build|bake|produce|create|develop)|our (products?|services?|range|collection|menu)|(offers|sells|makes|provides|designs|builds|bakes|produces|develops)|produz|vendemos|oferecemos|fabricamos|desenvolvemos|os nossos (produtos|servi[cç]os))\b/i,
  audience:
    /\b(customers?|clients?|audience|designed for|for (people|teams|families|professionals|businesses)|clientes|destinad[oa]s? a|p[uú]blico)\b/i,
  differentiator:
    /\b(unlike|only|unique|first|patented|exclusive|different|[uú]nic[oa]|exclusiv[oa]|diferente|pioneir[oa])\b/i,
  proof:
    /(\b\d[\d.,]*\s*(%|percent|customers|clients|stores|years|anos|lojas|clientes)\b|\b(award|certified|certifica[cç][aã]o|pr[eé]mio|since \d{4}|desde \d{4})\b)/i,
  location:
    /\b(based in|headquartered|located in|stores? in|sede em|localizad[oa] em|lojas? em)\b/i,
  contact:
    /(\b[\w.+-]+@[\w-]+\.[\w.]+\b|\+?\d[\d\s]{7,}\d|\bwww\.[\w-]+\.\w+)/i,
  values:
    /\b(we believe|mission|values?|sustainab\w*|commit\w*|miss[aã]o|valores|acreditamos|sustent[aá]vel)\b/i,
};

function sentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 20 && sentence.length <= 400);
}

export function extractFactCandidates(
  passages: readonly KnowledgePassage[],
  maxPerCategory = 8,
): FactCandidate[] {
  const counts = new Map<CompanyFactCategory, number>();
  const out: FactCandidate[] = [];
  for (const passage of passages)
    for (const sentence of sentences(passage.text)) {
      const category = companyFactCategories.find((name) =>
        cues[name].test(sentence),
      );
      if (!category) continue;
      const count = counts.get(category) ?? 0;
      if (count >= maxPerCategory) continue;
      counts.set(category, count + 1);
      out.push({
        category,
        statement: sentence,
        quote: sentence,
        chunkId: passage.id,
      });
    }
  return out;
}
