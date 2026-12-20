// Fase 23 (Character & Avatar Studio): an original character is a sheet of
// fixed traits, a seed and a palette. Every shot prompt carries the same
// trait block and seed, so the generator sees the same character; the
// continuity review compares the shots' colours with the sheet and flags
// a shot that drifts for a person to look at.

export type CharacterSheet = Readonly<{
  id: string;
  name: string;
  traits: readonly string[]; // "short curly red hair", "green raincoat"...
  seed: number;
  palette: readonly string[]; // hex colours that must stay visible
  original: true; // a character made here, not a real person or IP
}>;

export function characterPrompt(
  sheet: CharacterSheet,
  shot: { action: string; setting: string; framing?: string },
) {
  return [
    `${sheet.name}, ${sheet.traits.join(", ")}`,
    shot.action,
    shot.setting,
    shot.framing ?? "medium shot",
    "consistent character design",
  ].join(". ");
}

export const traitBlock = (sheet: CharacterSheet) =>
  `${sheet.name}, ${sheet.traits.join(", ")}`;

export type ShotColours = Readonly<{
  shotId: string;
  colours: readonly { hex: string; share: number }[];
}>;

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
const distance = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

export const CONTINUITY_MAX_DISTANCE = 60;
// Share of the picture (all shades within the distance added together).
// Small details such as boots cover well under 1% of a medium shot.
export const CONTINUITY_MIN_SHARE = 0.003;

// For each shot: which sheet colours are present (close enough and with
// some area, adding up every nearby shade). A shot missing any of them
// needs review.
export function reviewContinuity(
  sheet: CharacterSheet,
  shots: readonly ShotColours[],
) {
  return shots.map((shot) => {
    const missing = sheet.palette.filter(
      (colour) =>
        shot.colours
          .filter((c) => distance(c.hex, colour) <= CONTINUITY_MAX_DISTANCE)
          .reduce((sum, c) => sum + c.share, 0) < CONTINUITY_MIN_SHARE,
    );
    return {
      shotId: shot.shotId,
      consistent: missing.length === 0,
      missing,
      needsReview: missing.length > 0,
    };
  });
}
