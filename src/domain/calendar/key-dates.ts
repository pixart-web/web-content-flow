import { z } from "zod";

// Seasonal and commemorative dates per country, computed locally (no external
// calendar API). Fixed dates, Easter-based dates (computus) and "nth weekday"
// rules. The list is a planning aid, not an official holiday register.

export const KEY_DATE_COUNTRIES = [
  "PT",
  "BR",
  "ES",
  "FR",
  "DE",
  "IT",
  "GB",
  "US",
] as const;
export const KeyDateCountrySchema = z.enum(KEY_DATE_COUNTRIES);
export type KeyDateCountry = z.infer<typeof KeyDateCountrySchema>;

export const COUNTRY_LABELS: Record<KeyDateCountry, string> = {
  PT: "Portugal",
  BR: "Brazil",
  ES: "Spain",
  FR: "France",
  DE: "Germany",
  IT: "Italy",
  GB: "United Kingdom",
  US: "United States",
};

export type KeyDateKind = "HOLIDAY" | "COMMERCIAL" | "AWARENESS";
export type KeyDate = { date: string; name: string; kind: KeyDateKind };

const iso = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

// Anonymous Gregorian algorithm (Meeus/Jones/Butcher).
export function easterSunday(year: number) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

function shift(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// nth (1-based) weekday (0 = Sunday) of a month; n = -1 means the last one.
function nthWeekday(year: number, month: number, weekday: number, n: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return iso(year, month, day);
  }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const last = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  return iso(year, month, lastDay - ((last - weekday + 7) % 7));
}

type Rule = (year: number) => KeyDate[];
const fixed =
  (
    month: number,
    day: number,
    name: string,
    kind: KeyDateKind = "HOLIDAY",
  ): Rule =>
  (year) => [{ date: iso(year, month, day), name, kind }];
const easter =
  (offset: number, name: string, kind: KeyDateKind = "HOLIDAY"): Rule =>
  (year) => [{ date: shift(easterSunday(year), offset), name, kind }];
const nth =
  (
    month: number,
    weekday: number,
    n: number,
    name: string,
    kind: KeyDateKind = "COMMERCIAL",
  ): Rule =>
  (year) => [{ date: nthWeekday(year, month, weekday, n), name, kind }];

const common: Rule[] = [
  fixed(1, 1, "New Year's Day"),
  fixed(2, 14, "Valentine's Day", "COMMERCIAL"),
  fixed(3, 8, "International Women's Day", "AWARENESS"),
  fixed(4, 22, "Earth Day", "AWARENESS"),
  fixed(10, 31, "Halloween", "COMMERCIAL"),
  fixed(12, 24, "Christmas Eve", "COMMERCIAL"),
  fixed(12, 25, "Christmas Day"),
  fixed(12, 31, "New Year's Eve", "COMMERCIAL"),
  // Black Friday follows US Thanksgiving and is used in retail everywhere.
  (year) => [
    {
      date: shift(nthWeekday(year, 11, 4, 4), 1),
      name: "Black Friday",
      kind: "COMMERCIAL",
    },
    {
      date: shift(nthWeekday(year, 11, 4, 4), 4),
      name: "Cyber Monday",
      kind: "COMMERCIAL",
    },
  ],
];

const RULES: Record<KeyDateCountry, Rule[]> = {
  PT: [
    easter(-47, "Carnival"),
    easter(-2, "Good Friday"),
    easter(0, "Easter Sunday"),
    easter(60, "Corpus Christi"),
    fixed(3, 19, "Father's Day", "COMMERCIAL"),
    fixed(4, 25, "Freedom Day"),
    fixed(5, 1, "Labour Day"),
    nth(5, 0, 1, "Mother's Day"),
    fixed(6, 1, "Children's Day", "COMMERCIAL"),
    fixed(6, 10, "Portugal Day"),
    fixed(6, 13, "Santo António (Lisbon)", "COMMERCIAL"),
    fixed(6, 24, "São João (Porto)", "COMMERCIAL"),
    fixed(8, 15, "Assumption Day"),
    fixed(10, 5, "Republic Day"),
    fixed(11, 1, "All Saints' Day"),
    fixed(11, 11, "São Martinho", "COMMERCIAL"),
    fixed(12, 1, "Restoration of Independence"),
    fixed(12, 8, "Immaculate Conception"),
  ],
  BR: [
    easter(-47, "Carnival"),
    easter(-2, "Good Friday"),
    easter(0, "Easter Sunday"),
    easter(60, "Corpus Christi"),
    fixed(4, 21, "Tiradentes"),
    fixed(5, 1, "Labour Day"),
    nth(5, 0, 2, "Mother's Day"),
    fixed(6, 12, "Dia dos Namorados", "COMMERCIAL"),
    nth(8, 0, 2, "Father's Day"),
    fixed(9, 7, "Independence Day"),
    fixed(10, 12, "Our Lady of Aparecida / Children's Day"),
    fixed(11, 2, "All Souls' Day"),
    fixed(11, 15, "Republic Proclamation Day"),
    fixed(11, 20, "Black Consciousness Day"),
  ],
  ES: [
    fixed(1, 6, "Epiphany"),
    easter(-3, "Maundy Thursday"),
    easter(-2, "Good Friday"),
    easter(0, "Easter Sunday"),
    fixed(3, 19, "Father's Day", "COMMERCIAL"),
    fixed(5, 1, "Labour Day"),
    nth(5, 0, 1, "Mother's Day"),
    fixed(8, 15, "Assumption Day"),
    fixed(10, 12, "National Day of Spain"),
    fixed(11, 1, "All Saints' Day"),
    fixed(12, 6, "Constitution Day"),
    fixed(12, 8, "Immaculate Conception"),
  ],
  FR: [
    easter(1, "Easter Monday"),
    fixed(5, 1, "Labour Day"),
    fixed(5, 8, "Victory in Europe Day"),
    easter(39, "Ascension Day"),
    easter(50, "Whit Monday"),
    nth(5, 0, -1, "Mother's Day"),
    nth(6, 0, 3, "Father's Day"),
    fixed(6, 21, "Fête de la Musique", "COMMERCIAL"),
    fixed(7, 14, "Bastille Day"),
    fixed(8, 15, "Assumption Day"),
    fixed(11, 1, "All Saints' Day"),
    fixed(11, 11, "Armistice Day"),
  ],
  DE: [
    easter(-2, "Good Friday"),
    easter(1, "Easter Monday"),
    fixed(5, 1, "Labour Day"),
    easter(39, "Ascension Day"),
    easter(50, "Whit Monday"),
    nth(5, 0, 2, "Mother's Day"),
    fixed(10, 3, "German Unity Day"),
    fixed(12, 26, "St Stephen's Day"),
  ],
  IT: [
    fixed(1, 6, "Epiphany"),
    easter(0, "Easter Sunday"),
    easter(1, "Easter Monday"),
    fixed(3, 19, "Father's Day", "COMMERCIAL"),
    fixed(4, 25, "Liberation Day"),
    fixed(5, 1, "Labour Day"),
    nth(5, 0, 2, "Mother's Day"),
    fixed(6, 2, "Republic Day"),
    fixed(8, 15, "Ferragosto"),
    fixed(11, 1, "All Saints' Day"),
    fixed(12, 8, "Immaculate Conception"),
    fixed(12, 26, "St Stephen's Day"),
  ],
  GB: [
    easter(-21, "Mothering Sunday", "COMMERCIAL"),
    easter(-2, "Good Friday"),
    easter(1, "Easter Monday"),
    nth(5, 1, 1, "Early May bank holiday"),
    nth(5, 1, -1, "Spring bank holiday"),
    nth(6, 0, 3, "Father's Day"),
    nth(8, 1, -1, "Summer bank holiday"),
    fixed(11, 5, "Bonfire Night", "COMMERCIAL"),
    fixed(12, 26, "Boxing Day"),
  ],
  US: [
    nth(1, 1, 3, "Martin Luther King Jr. Day", "HOLIDAY"),
    nth(2, 1, 3, "Presidents' Day", "HOLIDAY"),
    fixed(3, 17, "St Patrick's Day", "COMMERCIAL"),
    easter(0, "Easter Sunday"),
    nth(5, 0, 2, "Mother's Day"),
    nth(5, 1, -1, "Memorial Day", "HOLIDAY"),
    nth(6, 0, 3, "Father's Day"),
    fixed(6, 19, "Juneteenth"),
    fixed(7, 4, "Independence Day"),
    nth(9, 1, 1, "Labor Day", "HOLIDAY"),
    nth(11, 4, 4, "Thanksgiving", "HOLIDAY"),
    fixed(11, 11, "Veterans Day"),
  ],
};

export function keyDatesBetween(
  country: KeyDateCountry,
  startDate: string,
  endDate: string,
): KeyDate[] {
  if (startDate > endDate) return [];
  const first = Number(startDate.slice(0, 4));
  const last = Number(endDate.slice(0, 4));
  const found = new Map<string, KeyDate>();
  for (let year = first; year <= Math.min(last, first + 5); year += 1)
    for (const rule of [...common, ...RULES[country]])
      for (const entry of rule(year))
        if (entry.date >= startDate && entry.date <= endDate)
          found.set(`${entry.date}|${entry.name}`, entry);
  return [...found.values()].sort((a, b) =>
    a.date === b.date
      ? a.name.localeCompare(b.name)
      : a.date.localeCompare(b.date),
  );
}
