// SEO Studio: deterministic on-page analysis of generated content. No AI and
// no network: every check reads only the snapshot, so it runs offline and the
// same input always gives the same report.

export type SeoLanguage = "en" | "pt";

export type SeoDocument = {
  id: string;
  kind: "WEBSITE_PAGE" | "ARTICLE" | "COPY";
  name: string;
  /** Suggested URL path, e.g. "/about". */
  path: string;
  title?: string | undefined;
  metaDescription?: string | undefined;
  h1?: string | undefined;
  headings: string[];
  paragraphs: string[];
  primaryKeyword?: string | undefined;
  secondaryKeywords: string[];
  faq: { question: string; answer: string }[];
  callsToAction: string[];
};

export type SeoCheckStatus = "pass" | "warn" | "fail";
export type SeoCheck = {
  id: string;
  label: string;
  status: SeoCheckStatus;
  detail: string;
};

export type SeoPageReport = {
  document: SeoDocument;
  score: number;
  checks: SeoCheck[];
  stats: {
    words: number;
    sentences: number;
    readability: number;
    readabilityLabel: string;
    keywordDensity: number | null;
    longSentenceShare: number;
  };
};

export type SeoLinkSuggestion = {
  fromId: string;
  toId: string;
  anchor: string;
  reason: string;
};

export type SeoSiteReport = {
  pages: SeoPageReport[];
  score: number;
  siteChecks: SeoCheck[];
  links: SeoLinkSuggestion[];
};

const WEIGHT: Record<SeoCheckStatus, number> = { pass: 1, warn: 0.5, fail: 0 };

/** Lowercase, without diacritics, single spaces: for matching only. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function words(text: string): string[] {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
}

export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => words(sentence).length > 0);
}

export function syllables(word: string, language: SeoLanguage): number {
  const plain = normalize(word).replace(/\s/g, "");
  if (!plain) return 0;
  const groups = plain.match(/[aeiouy]+/g)?.length ?? 0;
  let count = groups;
  // English: a final silent "e" ("make", "page") is not a syllable, but a
  // final consonant + "le" is ("ta-ble").
  if (
    language === "en" &&
    /[^aeiouy]e$/.test(plain) &&
    !/[^aeiouy]le$/.test(plain) &&
    count > 1
  )
    count -= 1;
  return Math.max(1, count);
}

/**
 * Flesch Reading Ease: English (Flesch, 1948) or the Portuguese adaptation
 * (Martins et al., 1996: +42 on the constant). 0–100, higher is easier.
 */
export function readability(
  text: string,
  language: SeoLanguage,
): { score: number; label: string } {
  const allWords = words(text);
  const allSentences = sentences(text);
  if (allWords.length === 0 || allSentences.length === 0)
    return { score: 0, label: "No text" };
  const syllableCount = allWords.reduce(
    (total, word) => total + syllables(word, language),
    0,
  );
  const constant = language === "pt" ? 248.835 : 206.835;
  const raw =
    constant -
    1.015 * (allWords.length / allSentences.length) -
    84.6 * (syllableCount / allWords.length);
  const score = Math.round(Math.min(100, Math.max(0, raw)));
  const label =
    score >= 70
      ? "Easy"
      : score >= 50
        ? "Fairly easy"
        : score >= 30
          ? "Difficult"
          : "Very difficult";
  return { score, label };
}

function occurrences(haystack: string, needle: string): number {
  const text = ` ${normalize(haystack)} `;
  const term = normalize(needle);
  if (!term) return 0;
  let count = 0;
  let index = text.indexOf(` ${term} `);
  while (index !== -1) {
    count += 1;
    index = text.indexOf(` ${term} `, index + term.length + 1);
  }
  return count;
}

export function contains(haystack: string | undefined, needle: string) {
  return haystack ? occurrences(haystack, needle) > 0 : false;
}

function check(
  id: string,
  label: string,
  status: SeoCheckStatus,
  detail: string,
): SeoCheck {
  return { id, label, status, detail };
}

export function auditDocument(
  document: SeoDocument,
  language: SeoLanguage,
): SeoPageReport {
  const body = document.paragraphs.join("\n");
  const fullText = [document.h1 ?? "", ...document.headings, body].join("\n");
  const wordCount = words(body).length;
  const sentenceList = sentences(body);
  const long = sentenceList.filter((sentence) => words(sentence).length > 25);
  const longShare =
    sentenceList.length === 0 ? 0 : long.length / sentenceList.length;
  const read = readability(body, language);
  const keyword = document.primaryKeyword?.trim();
  const keywordWords = keyword ? words(keyword).length : 0;
  const density =
    keyword && wordCount > 0
      ? (occurrences(fullText, keyword) * keywordWords) / words(fullText).length
      : null;
  const checks: SeoCheck[] = [];

  const titleLength = document.title?.trim().length ?? 0;
  checks.push(
    !document.title
      ? check("title", "Meta title", "fail", "No meta title.")
      : titleLength < 30
        ? check(
            "title",
            "Meta title",
            "warn",
            `${titleLength} characters: short. Aim for 30–60.`,
          )
        : titleLength > 60
          ? check(
              "title",
              "Meta title",
              "warn",
              `${titleLength} characters: Google may cut it after about 60.`,
            )
          : check("title", "Meta title", "pass", `${titleLength} characters.`),
  );
  const metaLength = document.metaDescription?.trim().length ?? 0;
  checks.push(
    !document.metaDescription
      ? check(
          "meta",
          "Meta description",
          "fail",
          "No meta description: search engines will pick text themselves.",
        )
      : metaLength < 70 || metaLength > 160
        ? check(
            "meta",
            "Meta description",
            "warn",
            `${metaLength} characters. Aim for 70–160.`,
          )
        : check(
            "meta",
            "Meta description",
            "pass",
            `${metaLength} characters.`,
          ),
  );
  checks.push(
    document.h1
      ? check("h1", "H1 heading", "pass", document.h1)
      : check("h1", "H1 heading", "fail", "No main heading."),
  );
  checks.push(
    document.headings.length >= 2
      ? check(
          "headings",
          "Subheadings",
          "pass",
          `${document.headings.length} subheadings structure the page.`,
        )
      : check(
          "headings",
          "Subheadings",
          "warn",
          "Fewer than 2 subheadings: long text is harder to scan.",
        ),
  );
  const duplicates = document.headings.filter(
    (heading, index, all) =>
      all.findIndex((other) => normalize(other) === normalize(heading)) !==
      index,
  );
  if (duplicates.length > 0)
    checks.push(
      check(
        "duplicate-headings",
        "Repeated subheadings",
        "warn",
        `Repeated: ${[...new Set(duplicates)].join(", ")}.`,
      ),
    );

  if (!keyword) {
    checks.push(
      check(
        "keyword",
        "Focus keyword",
        "warn",
        "No focus keyword: set one to check placement and density.",
      ),
    );
  } else {
    const intro = words(body).slice(0, 100).join(" ");
    const placements = [
      ["title", "meta title", document.title],
      ["meta", "meta description", document.metaDescription],
      ["h1", "H1", document.h1],
      ["intro", "first 100 words", intro],
    ] as const;
    const missing = placements
      .filter(([, , text]) => !contains(text, keyword))
      .map(([, label]) => label);
    checks.push(
      missing.length === 0
        ? check(
            "keyword-placement",
            "Focus keyword placement",
            "pass",
            `“${keyword}” appears in the title, meta description, H1 and introduction.`,
          )
        : check(
            "keyword-placement",
            "Focus keyword placement",
            missing.length >= 3 ? "fail" : "warn",
            `“${keyword}” is missing from: ${missing.join(", ")}.`,
          ),
    );
    const percent = (density ?? 0) * 100;
    checks.push(
      percent > 3
        ? check(
            "keyword-density",
            "Keyword density",
            "warn",
            `${percent.toFixed(1)}%: reads as keyword stuffing. Keep it under 3%.`,
          )
        : percent < 0.5
          ? check(
              "keyword-density",
              "Keyword density",
              "warn",
              `${percent.toFixed(1)}%: the keyword is rare. Aim for 0.5–2.5%.`,
            )
          : check(
              "keyword-density",
              "Keyword density",
              "pass",
              `${percent.toFixed(1)}%.`,
            ),
    );
  }

  const minimumWords = document.kind === "ARTICLE" ? 800 : 300;
  checks.push(
    wordCount >= minimumWords
      ? check("length", "Content length", "pass", `${wordCount} words.`)
      : check(
          "length",
          "Content length",
          "warn",
          `${wordCount} words: thin for ranking. Aim for ${minimumWords}+.`,
        ),
  );
  checks.push(
    check(
      "readability",
      "Readability",
      read.score >= 50 ? "pass" : read.score >= 30 ? "warn" : "fail",
      `Flesch ${read.score} (${read.label.toLocaleLowerCase()}).`,
    ),
  );
  checks.push(
    longShare <= 0.25
      ? check(
          "sentences",
          "Sentence length",
          "pass",
          `${Math.round(longShare * 100)}% of sentences have more than 25 words.`,
        )
      : check(
          "sentences",
          "Sentence length",
          "warn",
          `${Math.round(longShare * 100)}% of sentences have more than 25 words. Keep it under 25%.`,
        ),
  );
  if (document.kind !== "COPY")
    checks.push(
      document.callsToAction.length > 0
        ? check(
            "cta",
            "Call to action",
            "pass",
            document.callsToAction.join(" · "),
          )
        : check("cta", "Call to action", "warn", "No call to action."),
    );

  const score = Math.round(
    (checks.reduce((total, item) => total + WEIGHT[item.status], 0) /
      checks.length) *
      100,
  );
  return {
    document,
    score,
    checks,
    stats: {
      words: wordCount,
      sentences: sentenceList.length,
      readability: read.score,
      readabilityLabel: read.label,
      keywordDensity: density,
      longSentenceShare: longShare,
    },
  };
}

/**
 * Internal links: page A should link to page B when A's text mentions B's
 * focus keyword or name and A is not B.
 */
export function suggestInternalLinks(
  documents: SeoDocument[],
): SeoLinkSuggestion[] {
  const suggestions: SeoLinkSuggestion[] = [];
  for (const from of documents) {
    const text = from.paragraphs.join("\n");
    for (const to of documents) {
      if (to.id === from.id) continue;
      const anchors = [to.primaryKeyword, to.name].filter(
        (anchor): anchor is string =>
          typeof anchor === "string" && words(anchor).length > 0,
      );
      const anchor = anchors.find((candidate) => contains(text, candidate));
      if (anchor)
        suggestions.push({
          fromId: from.id,
          toId: to.id,
          anchor,
          reason: `“${from.name}” mentions “${anchor}”: link it to ${to.path}.`,
        });
    }
  }
  return suggestions;
}

export function auditSite(
  documents: SeoDocument[],
  language: SeoLanguage,
): SeoSiteReport {
  const pages = documents.map((document) => auditDocument(document, language));
  const siteChecks: SeoCheck[] = [];
  for (const [field, label] of [
    ["title", "meta titles"],
    ["metaDescription", "meta descriptions"],
  ] as const) {
    const seen = new Map<string, string[]>();
    for (const document of documents) {
      const value = document[field];
      if (!value) continue;
      const key = normalize(value);
      seen.set(key, [...(seen.get(key) ?? []), document.name]);
    }
    const repeated = [...seen.values()].filter((names) => names.length > 1);
    siteChecks.push(
      repeated.length === 0
        ? check(
            `unique-${field}`,
            `Unique ${label}`,
            "pass",
            `Every page has its own ${label.slice(0, -1)}.`,
          )
        : check(
            `unique-${field}`,
            `Unique ${label}`,
            "warn",
            repeated.map((names) => names.join(" = ")).join("; "),
          ),
    );
  }
  const keywords = new Map<string, string[]>();
  for (const document of documents) {
    if (!document.primaryKeyword) continue;
    const key = normalize(document.primaryKeyword);
    keywords.set(key, [...(keywords.get(key) ?? []), document.name]);
  }
  const cannibal = [...keywords.entries()].filter(
    ([, names]) => names.length > 1,
  );
  siteChecks.push(
    cannibal.length === 0
      ? check(
          "cannibalization",
          "Keyword cannibalization",
          "pass",
          "No two pages target the same focus keyword.",
        )
      : check(
          "cannibalization",
          "Keyword cannibalization",
          "warn",
          cannibal
            .map(([keyword, names]) => `“${keyword}”: ${names.join(", ")}`)
            .join("; "),
        ),
  );
  const score =
    pages.length === 0
      ? 0
      : Math.round(
          pages.reduce((total, page) => total + page.score, 0) / pages.length,
        );
  return { pages, score, siteChecks, links: suggestInternalLinks(documents) };
}

/** JSON-LD (schema.org) for a page: WebPage or Article, FAQPage, Organization. */
export function buildJsonLd(
  document: SeoDocument,
  options: { brandName: string; languageTag: string },
): Record<string, unknown>[] {
  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: options.brandName,
  };
  const main =
    document.kind === "ARTICLE"
      ? {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: document.h1 ?? document.title ?? document.name,
          ...(document.metaDescription
            ? { description: document.metaDescription }
            : {}),
          inLanguage: options.languageTag,
          author: { "@type": "Organization", name: options.brandName },
          publisher: { "@type": "Organization", name: options.brandName },
          ...(document.primaryKeyword
            ? {
                keywords: [
                  document.primaryKeyword,
                  ...document.secondaryKeywords,
                ].join(", "),
              }
            : {}),
        }
      : {
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: document.title ?? document.name,
          ...(document.metaDescription
            ? { description: document.metaDescription }
            : {}),
          inLanguage: options.languageTag,
          isPartOf: { "@type": "WebSite", name: options.brandName },
        };
  const blocks: Record<string, unknown>[] = [main];
  if (document.faq.length > 0)
    blocks.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: document.faq.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    });
  blocks.push(organization);
  return blocks;
}

export function renderSeoReportMarkdown(
  report: SeoSiteReport,
  options: { projectName: string; generatedAt: Date },
): string {
  const icon: Record<SeoCheckStatus, string> = {
    pass: "✅",
    warn: "⚠️",
    fail: "❌",
  };
  const lines = [
    `# SEO report — ${options.projectName}`,
    "",
    `Generated ${options.generatedAt.toISOString().slice(0, 10)} by Web Content Flow (on-page analysis, offline). Overall score: **${report.score}/100**.`,
    "",
    "## Site",
    "",
    ...report.siteChecks.map(
      (item) => `- ${icon[item.status]} **${item.label}:** ${item.detail}`,
    ),
    "",
    "## Pages",
    "",
    "| Page | Score | Words | Readability | Focus keyword |",
    "|---|---|---|---|---|",
    ...report.pages.map(
      (page) =>
        `| ${page.document.name} | ${page.score} | ${page.stats.words} | ${page.stats.readability} (${page.stats.readabilityLabel}) | ${page.document.primaryKeyword ?? "—"} |`,
    ),
  ];
  for (const page of report.pages) {
    lines.push("", `### ${page.document.name} — ${page.score}/100`, "");
    for (const item of page.checks)
      lines.push(`- ${icon[item.status]} **${item.label}:** ${item.detail}`);
  }
  if (report.links.length > 0) {
    lines.push("", "## Internal link suggestions", "");
    for (const link of report.links) lines.push(`- ${link.reason}`);
  }
  return `${lines.join("\n")}\n`;
}
