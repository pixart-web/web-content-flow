import { z } from "zod";

export const MEMORY_KINDS = {
  PREFERENCE: "Preference",
  DECISION: "Decision",
  AVOID: "Avoid",
  FACT: "Confirmed fact",
} as const;
export type MemoryKind = keyof typeof MEMORY_KINDS;

export const MemoryInputSchema = z.object({
  kind: z.enum(Object.keys(MEMORY_KINDS) as [MemoryKind, ...MemoryKind[]]),
  text: z
    .string()
    .trim()
    .min(3, "Write at least a few words.")
    .max(500, "Keep each memory under 500 characters."),
});

/** At most this many memories go into a prompt: pinned first, then newest. */
export const MEMORY_PROMPT_LIMIT = 20;

/** Memories as short, labelled lines for the generation context. They are the
 * owner's own notes, but still data: the prompt marks them as such. */
export function memoryLines(
  memories: readonly {
    kind: string;
    text: string;
    pinned: boolean;
    createdAt: Date;
  }[],
) {
  return [...memories]
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .slice(0, MEMORY_PROMPT_LIMIT)
    .map(
      (memory) =>
        `${MEMORY_KINDS[memory.kind as MemoryKind] ?? "Note"}: ${memory.text.replace(/\s+/g, " ")}`,
    )
    .reduce<string[]>((lines, line) => {
      // A bounded share of the context budget.
      const used = lines.reduce((sum, value) => sum + value.length, 0);
      return used + line.length > MEMORY_PROMPT_CHARS
        ? lines
        : [...lines, line];
    }, []);
}

export const MEMORY_PROMPT_CHARS = 3000;

const WORD = /[\p{L}][\p{L}'’-]{3,}/gu;
const words = (text: string) =>
  new Set(
    (text.toLocaleLowerCase().match(WORD) ?? []).map((w) =>
      w.replace(/['’]s$/, ""),
    ),
  );

/** Words the owner keeps removing when editing generated text: present in the
 * generated version, gone from the edited one, in at least `minItems` pieces.
 * A plain signal for "Avoid" memories; the owner confirms each one. */
export function removedWordSuggestions(
  pairs: readonly { generated: string; edited: string }[],
  minItems = 2,
) {
  const counts = new Map<string, number>();
  for (const pair of pairs) {
    const after = words(pair.edited);
    for (const word of words(pair.generated))
      if (!after.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= minItems)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));
}
