// Fase 08 (Naming & Brand Strategy): compare candidate names against the
// project brief. Scores are deterministic and explained; nothing here
// claims a name is available. Trademark, domain and social handle checks
// need outside registries, so they are always listed as pending for the
// owner to do (no paid or online service is called).

export type NamingBrief = Readonly<{
  brandName?: string;
  businessDescription?: string;
  productOrService?: string;
  valueProposition?: string;
  keywords?: readonly string[];
  competitors?: readonly string[];
  toneOfVoice?: string;
  outputLanguage?: string;
}>;

export type NameCriterion = Readonly<{
  id: "relevance" | "length" | "pronounceable" | "distinct" | "clean";
  label: string;
  score: number; // 0..5
  note: string;
}>;

export type PendingCheck = Readonly<{
  id: "trademark" | "domain" | "social" | "language";
  label: string;
  status: "pending";
  how: string;
}>;

export type NameAssessment = Readonly<{
  name: string;
  total: number; // 0..25
  criteria: readonly NameCriterion[];
  pending: readonly PendingCheck[];
  warnings: readonly string[];
}>;

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const words = (text: string) =>
  normalize(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4);

function stems(text: string) {
  const map = new Map<string, string>();
  for (const word of words(text))
    if (!map.has(word.slice(0, 5))) map.set(word.slice(0, 5), word);
  return map;
}

// Levenshtein distance, for "too close to a competitor".
export function editDistance(a: string, b: string) {
  const x = normalize(a).replace(/[^a-z0-9]/g, "");
  const y = normalize(b).replace(/[^a-z0-9]/g, "");
  const row = Array.from({ length: y.length + 1 }, (_, index) => index);
  for (let i = 1; i <= x.length; i += 1) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= y.length; j += 1) {
      const current = row[j]!;
      row[j] = Math.min(
        row[j]! + 1,
        row[j - 1]! + 1,
        previous + (x[i - 1] === y[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }
  return row[y.length]!;
}

const clamp = (value: number) => Math.max(0, Math.min(5, Math.round(value)));

function relevance(name: string, brief: NamingBrief): NameCriterion {
  const briefStems = stems(
    [
      brief.businessDescription,
      brief.productOrService,
      brief.valueProposition,
      ...(brief.keywords ?? []),
    ]
      .filter(Boolean)
      .join(" "),
  );
  const nameText = normalize(name).replace(/[^a-z0-9]/g, "");
  const hits = [...briefStems]
    .filter(([stem]) => stem.length >= 4 && nameText.includes(stem.slice(0, 4)))
    .map(([, word]) => word);
  return {
    id: "relevance",
    label: "Fits the brief",
    score: clamp(hits.length === 0 ? 1 : 2 + hits.length * 1.5),
    note:
      hits.length === 0
        ? "No link to the words of the brief; the meaning must come from the story."
        : `Echoes the brief: ${hits.slice(0, 3).join(", ")}.`,
  };
}

function lengthScore(name: string): NameCriterion {
  const letters = normalize(name).replace(/[^a-z]/g, "").length;
  const score =
    letters <= 3
      ? 2
      : letters <= 8
        ? 5
        : letters <= 11
          ? 4
          : letters <= 14
            ? 2
            : 1;
  return {
    id: "length",
    label: "Short and easy to type",
    score,
    note: `${letters} letters.`,
  };
}

function pronounceable(name: string): NameCriterion {
  const text = normalize(name).replace(/[^a-z]/g, "");
  const clusters = text.match(/[^aeiouy]{4,}/g) ?? [];
  const vowels = (text.match(/[aeiouy]/g) ?? []).length;
  const ratio = text.length ? vowels / text.length : 0;
  let score = 5;
  if (clusters.length) score -= 2 * clusters.length;
  if (ratio < 0.25 || ratio > 0.75) score -= 2;
  return {
    id: "pronounceable",
    label: "Easy to say",
    score: clamp(score),
    note: clusters.length
      ? `Hard consonant group: ${clusters.join(", ")}.`
      : "No hard consonant groups.",
  };
}

function distinct(name: string, brief: NamingBrief): NameCriterion {
  const others = [...(brief.competitors ?? [])].filter(Boolean);
  if (others.length === 0)
    return {
      id: "distinct",
      label: "Different from competitors",
      score: 3,
      note: "No competitors in the brief to compare with.",
    };
  const closest = others
    .map((other) => ({ other, distance: editDistance(name, other) }))
    .sort((a, b) => a.distance - b.distance)[0]!;
  const base = Math.max(
    normalize(name).length,
    normalize(closest.other).length,
  );
  const similarity = base ? 1 - closest.distance / base : 0;
  return {
    id: "distinct",
    label: "Different from competitors",
    score: clamp(5 - similarity * 6),
    note:
      similarity >= 0.6
        ? `Too close to ${closest.other}.`
        : `Closest competitor: ${closest.other}.`,
  };
}

// Words that read badly in the main languages of the product.
const unfortunate = ["merda", "puta", "caca", "shit", "fuck", "porn", "nazi"];

function clean(name: string): NameCriterion {
  const text = normalize(name);
  const found = unfortunate.filter((word) => text.includes(word));
  return {
    id: "clean",
    label: "No unwanted meanings",
    score: found.length ? 0 : 5,
    note: found.length
      ? `Contains "${found[0]}".`
      : "No unwanted words found in Portuguese or English.",
  };
}

export function pendingBrandChecks(name: string): PendingCheck[] {
  const slug = normalize(name).replace(/[^a-z0-9]+/g, "");
  return [
    {
      id: "trademark",
      label: "Trademark search",
      status: "pending",
      how: `Search "${name}" at INPI (Portugal), EUIPO and WIPO in the classes of the business.`,
    },
    {
      id: "domain",
      label: "Domain",
      status: "pending",
      how: `Check ${slug}.pt and ${slug}.com with a registrar.`,
    },
    {
      id: "social",
      label: "Social handles",
      status: "pending",
      how: `Check @${slug} on the networks this brand will use.`,
    },
    {
      id: "language",
      label: "Meaning in other languages",
      status: "pending",
      how: "Ask a native speaker in each market.",
    },
  ];
}

export function assessName(name: string, brief: NamingBrief): NameAssessment {
  const criteria = [
    relevance(name, brief),
    lengthScore(name),
    pronounceable(name),
    distinct(name, brief),
    clean(name),
  ];
  const warnings = criteria
    .filter((criterion) => criterion.score <= 1)
    .map((criterion) => `${criterion.label}: ${criterion.note}`);
  return {
    name: name.trim(),
    total: criteria.reduce((sum, criterion) => sum + criterion.score, 0),
    criteria,
    pending: pendingBrandChecks(name),
    warnings,
  };
}

export function compareNames(
  names: readonly string[],
  brief: NamingBrief,
): NameAssessment[] {
  const unique = [
    ...new Map(
      names
        .map((name) => name.trim())
        .filter((name) => name.length >= 2 && name.length <= 60)
        .map((name) => [normalize(name), name] as const),
    ).values(),
  ];
  return unique
    .map((name) => assessName(name, brief))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}
