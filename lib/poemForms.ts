import type { Lang } from "@/lib/poetry";

// Poem forms: how many lines a stanza has and the syllables each line
// should have (repeated down the stanza). The meter can depend on the
// poem's language, as an English sonnet runs on ten syllables, a Turkish
// one on eleven.

export type PoemFormId = "free" | "quatrain" | "koshma" | "haiku" | "sonnet" | "ghazal";

export type PoemForm = {
  id: PoemFormId;
  label: string;
  hint: string;
  // Lines in one stanza of the form.
  lines: number;
  // Syllables per line, or null for no target.
  meter: (lang: Lang) => number[] | null;
};

const fixed = (...syllables: number[]) => () => syllables;

export const POEM_FORMS: PoemForm[] = [
  { id: "free", label: "Serbest", hint: "Hece hedefi yok; yalnızca sayım ve uyak.", lines: 4, meter: () => null },
  { id: "quatrain", label: "Dörtlük", hint: "Dört dizelik kıta, sekizli hece.", lines: 4, meter: fixed(8) },
  { id: "koshma", label: "Koşma", hint: "Dörtlüklerden kurulan halk şiiri, on bir hece.", lines: 4, meter: fixed(11) },
  { id: "haiku", label: "Haiku", hint: "Üç dize: 5-7-5 hece.", lines: 3, meter: fixed(5, 7, 5) },
  { id: "sonnet", label: "Sone", hint: "On dört dize; Türkçede on bir, İngilizcede on hece.", lines: 14, meter: (lang) => (lang === "en" ? [10] : [11]) },
  { id: "ghazal", label: "Gazel", hint: "Beyitlerle ilerler; her beyit iki dize, on bir hece.", lines: 2, meter: fixed(11) },
];

export const FREE_FORM = POEM_FORMS[0];

// One empty stanza of the form: a paragraph whose lines are line breaks.
export function stanzaHtml(form: PoemForm) {
  return `<p>${Array.from({ length: form.lines }, () => "").join("<br>")}</p>`;
}
