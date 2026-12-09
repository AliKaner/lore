// Reading a poem's form: syllables per line, which line endings rhyme and
// how (in Turkish terms: redif, the repeated ending; kafiye, the matching
// sounds before it), and each stanza's rhyme scheme.

export type Lang = "tr" | "en";

const TR_VOWELS = "aeıioöuüâîû";
const EN_VOWELS = "aeiouy";

const lower = (lang: Lang, s: string) => s.toLocaleLowerCase(lang === "tr" ? "tr-TR" : "en-US");
// Letters only, so "yandı," and "yandı!" end alike; dashes part words.
const letters = (s: string) =>
  s.replace(/[-\u2010-\u2015]/gu, " ").replace(/[^\p{L}\s']/gu, "").replace(/\s+/gu, " ").trim();

/* ---------- Syllables ---------- */

// How a spelled-out letter sounds: Turkish vowels are one syllable and
// consonants two ("be", "ke"); English letters are one, but "w".
const spelledLetter = (lang: Lang, ch: string) =>
  lang === "en" ? (ch === "w" ? 3 : 1) : TR_VOWELS.includes(ch) ? 1 : 2;

// Turkish numbers as spoken: "iki bin yirmi" is five syllables.
const TR_UNITS = [0, 1, 2, 1, 1, 1, 2, 2, 2, 2]; // _ bir iki üç dört beş altı yedi sekiz dokuz
const TR_TENS = [0, 1, 2, 2, 1, 2, 2, 2, 2, 2]; // _ on yirmi otuz kırk elli altmış yetmiş seksen doksan
function trNumber(n: number): number {
  if (n === 0) return 2; // sıfır
  let count = 0;
  if (n >= 1000) {
    const thousands = Math.floor(n / 1000);
    count += (thousands === 1 ? 0 : trNumber(thousands)) + 1; // "bin" (one thousand: just "bin")
    n %= 1000;
  }
  if (n >= 100) {
    const hundreds = Math.floor(n / 100);
    count += (hundreds === 1 ? 0 : TR_UNITS[hundreds]) + 1; // "yüz"
    n %= 100;
  }
  return count + TR_TENS[Math.floor(n / 10)] + TR_UNITS[n % 10];
}

// English: a word is its vowel groups, with the usual silent endings
// (make, walked, makes) and the pairs that split in two (radio, idea).
const EN_WORDS: Record<string, number> = {
  every: 2, different: 2, evening: 2, interesting: 3, family: 3, camera: 3, vegetable: 3, comfortable: 3,
  poem: 2, poet: 2, poetry: 3, quiet: 2, science: 2, giant: 2, diet: 2, being: 2, seeing: 2, doing: 2,
  going: 2, idea: 3, area: 3, create: 2, people: 2, lion: 2, real: 1, our: 1, hour: 1, fire: 1, wire: 1,
  tired: 1, ocean: 2, heaven: 2, seven: 2, eleven: 3, beautiful: 3, once: 1, one: 1,
};
function englishWord(word: string): number {
  const known = EN_WORDS[word];
  if (known !== undefined) return known;
  let w = word.replace(/qu/gu, "q").replace(/^y(?=[aeiou])/u, "");
  if (w.length <= 2) return 1;
  // Silent endings: -ed (walked, but not wanted), -es (makes, but not boxes), -e (make, but not table).
  if (/[^aeioutd]ed$/u.test(w)) w = w.slice(0, -2);
  else if (/[^aeiouy]es$/u.test(w) && !/(?:[sxz]|[cs]h|[cg])es$/u.test(w)) w = w.slice(0, -2);
  else if (/[^aeiouy]e$/u.test(w) && !/[^aeiouy]le$/u.test(w)) w = w.slice(0, -1);
  let count = (w.match(/[aeiouy]+/gu) ?? []).length;
  // Pairs that sound as two: radio, media, duet — not nation, special.
  if (!/(?:[tsc]ion|[tc]ial|[tc]iou?s|cian|gion)/u.test(w)) count += (w.match(/ia|io|eo|uo|ua/gu) ?? []).length;
  return Math.max(1, count);
}

// A line's beat. Turkish: one syllable per vowel, numbers read aloud,
// abbreviations spelled out (TBMM, A.Ş.). English: see englishWord.
export function syllables(lang: Lang, line: string): number {
  let count = 0;
  for (const token of line.split(/[\s\u2010-\u2015-]+/u)) {
    const bare = token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, "");
    if (!bare) continue;
    // "A.Ş." and "T.C.": letters with dots between; "TBMM": capitals with no vowel.
    const dotted = /^(?:\p{L}\.){2,}\p{L}?$/u.test(bare);
    const capitals = /^\p{Lu}{2,6}$/u.test(bare) && ![...lower(lang, bare)].some((ch) => (lang === "tr" ? TR_VOWELS : EN_VOWELS).includes(ch));
    if (dotted || capitals) {
      for (const ch of lower(lang, bare.replace(/\./gu, ""))) count += spelledLetter(lang, ch);
      continue;
    }
    for (const piece of bare.split(/(\d+)/u)) {
      if (/^\d+$/u.test(piece)) {
        if (lang === "tr" && piece.length <= 6) count += trNumber(Number(piece));
        else if (lang === "tr") count += piece.length;
        continue;
      }
      const text = lower(lang, letters(piece));
      if (lang === "tr") count += [...text].filter((ch) => TR_VOWELS.includes(ch)).length;
      else for (const word of text.split(" ").filter(Boolean)) count += englishWord(word.replace(/'/gu, ""));
    }
  }
  return count;
}

/* ---------- Rhyme between two line endings ---------- */

// Common Turkish suffixes, longest first: an ending shared because of one
// of these is redif (an "ek redifi"), not rhyme.
const TR_SUFFIXES = [
  "acaksın", "eceksin", "mışsın", "mişsin", "muşsun", "müşsün", "acağım", "eceğim", "ıyorum", "iyorum", "uyorum", "üyorum",
  "ıyor", "iyor", "uyor", "üyor", "acak", "ecek", "mış", "miş", "muş", "müş", "ların", "lerin", "ları", "leri",
  "lar", "ler", "dır", "dir", "dur", "dür", "tır", "tir", "tur", "tür", "dım", "dim", "dum", "düm", "tım", "tim",
  "sın", "sin", "sun", "sün", "dan", "den", "tan", "ten", "ken", "dı", "di", "du", "dü", "tı", "ti", "tu", "tü",
  "ım", "im", "um", "üm", "ın", "in", "un", "ün", "da", "de", "ta", "te", "ca", "ce", "ça", "çe",
];

export type RhymeKind = "yarim" | "tam" | "zengin" | "redif";
export type Rhyme = {
  // How many matching sounds before the redif (the kafiye itself).
  sounds: number;
  kind: RhymeKind;
  // The shared ending, split into the rhyme and the redif after it.
  rhyme: string;
  redif: string;
};

function commonSuffix(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return a.slice(a.length - i);
}

const lastWords = (lang: Lang, line: string) => lower(lang, letters(line)).split(" ").filter(Boolean);

// A word as its ending sounds. English spelling: a silent final "e" doesn't
// sound ("are" rhymes with "star"). Turkish rhyme is by ear: â is a, and a
// final b, c, d, g is heard as p, ç, t, k (kitap / hesab, at / ad). The
// length stays the same, so letters can be counted back from the end.
export function heard(lang: Lang, word: string) {
  if (lang === "en") return word.length >= 3 ? word.replace(/([^aeiouy])e$/u, "$1") : word;
  return word.replace(/â/gu, "a").replace(/î/gu, "i").replace(/û/gu, "u").replace(/[bcdg]$/u, (c) => ({ b: "p", c: "ç", d: "t", g: "k" })[c]!);
}

// Whether two lines rhyme, and how. Whole repeated words at the end and
// shared Turkish suffixes count as redif; the matching sounds before them
// are the rhyme: one sound is half rhyme (yarım), two full (tam), three or
// more rich (zengin).
export function rhymeOf(lang: Lang, a: string, b: string): Rhyme | null {
  const wa = lastWords(lang, a);
  const wb = lastWords(lang, b);
  if (wa.length === 0 || wb.length === 0) return null;
  // Whole words repeated at the end of both lines.
  const repeated: string[] = [];
  while (wa.length > 1 && wb.length > 1 && wa[wa.length - 1] === wb[wb.length - 1]) {
    repeated.unshift(wa.pop()!);
    wb.pop();
  }
  const x = heard(lang, wa[wa.length - 1]);
  const y = heard(lang, wb[wb.length - 1]);
  if (x === y && repeated.length === 0) {
    // The same last word: redif only (or cinas, which we can't hear).
    return { sounds: 0, kind: "redif", rhyme: "", redif: x };
  }
  let shared = commonSuffix(x, y);
  let suffix = "";
  if (lang === "tr") {
    for (const s of TR_SUFFIXES) {
      // Only when a real stem (three letters or more) is left before it.
      if (shared.endsWith(s) && x.length - s.length >= 3 && y.length - s.length >= 3) {
        suffix = s;
        shared = shared.slice(0, shared.length - s.length);
        break;
      }
    }
  }
  const redif = [suffix, ...repeated].filter(Boolean).join(" ").trim();
  const sounds = [...shared].length;
  if (lang === "en") {
    // English rhyme: the last vowel group and what follows must match.
    const tail = (w: string) => /[aeiouy]+[^aeiouy]*$/u.exec(w)?.[0] ?? w;
    if (sounds === 0 || !shared.endsWith(tail(x)) && tail(x) !== tail(y)) return null;
    return { sounds, kind: sounds >= 3 ? "zengin" : sounds === 2 ? "tam" : "yarim", rhyme: shared, redif };
  }
  if (sounds === 0) return redif ? { sounds: 0, kind: "redif", rhyme: "", redif } : null;
  return { sounds, kind: sounds >= 3 ? "zengin" : sounds === 2 ? "tam" : "yarim", rhyme: shared, redif };
}

/* ---------- Stanzas ---------- */

export type LineInfo = { text: string; syllables: number; letter: string | null; rhyme: Rhyme | null };
export type StanzaInfo = {
  lines: LineInfo[];
  scheme: string;
  name: string | null;
  // The syllables every line has, when they all agree.
  meter: string | null;
  // The fewest and most syllables a line has.
  range: [number, number];
};

// Scheme names in Turkish poetics.
const SCHEMES: [RegExp, string][] = [
  [/^aa$/u, "beyit"],
  [/^aabb(cc)*$/u, "düz uyak"],
  [/^abab(cdcd)*$/u, "çapraz uyak"],
  [/^abba$/u, "sarma uyak"],
  [/^aa[x-]a$/u, "mani düzeni"],
  [/^aaba$/u, "rubai düzeni"],
  [/^aaaa+$/u, "tek uyak"],
];

// Lines rhyme together when they share a kafiye or redif strong enough to
// hear: two sounds, or one sound and a redif.
export const strong = (r: Rhyme | null) => !!r && (r.sounds >= 2 || (r.sounds >= 1 && !!r.redif) || r.kind === "redif");

export function analyzeStanza(lang: Lang, lines: string[]): StanzaInfo {
  const letters: (string | null)[] = new Array(lines.length).fill(null);
  const rhymes: (Rhyme | null)[] = new Array(lines.length).fill(null);
  let next = 0;
  for (let i = 0; i < lines.length; i++) {
    if (letters[i]) continue;
    const group = [i];
    for (let j = i + 1; j < lines.length; j++) {
      if (letters[j]) continue;
      const r = rhymeOf(lang, lines[i], lines[j]);
      if (strong(r)) {
        group.push(j);
        rhymes[j] = r;
        if (!rhymes[i]) rhymes[i] = r;
      }
    }
    if (group.length > 1) {
      const letter = String.fromCharCode(97 + next++);
      for (const k of group) letters[k] = letter;
    }
  }
  // Lines that rhyme with nothing get their own letter, marked with "x"
  // where Turkish usage expects it (mani: aaxa).
  const scheme = letters.map((l) => l ?? "x").join("");
  const normalized = (() => {
    let n = 0;
    const map = new Map<string, string>();
    return letters
      .map((l) => {
        if (!l) return String.fromCharCode(97 + n++);
        if (!map.has(l)) map.set(l, String.fromCharCode(97 + n++));
        return map.get(l)!;
      })
      .join("");
  })();
  let name = SCHEMES.find(([re]) => re.test(scheme) || re.test(normalized))?.[1] ?? null;
  const counts = lines.map((l) => syllables(lang, l));
  // The same aaxa shape is a mani when it runs on seven syllables, else a rubai.
  if (name === "mani düzeni" && !counts.every((c) => c === 7)) name = "rubai düzeni";
  const meter = counts.length > 1 && counts.every((c) => c === counts[0]) ? `${counts[0]}` : null;
  return {
    lines: lines.map((text, i) => ({ text, syllables: counts[i], letter: letters[i], rhyme: rhymes[i] })),
    scheme,
    name,
    meter,
    range: [Math.min(...counts), Math.max(...counts)],
  };
}

// The lines that miss the rhyme a target scheme asks for ("abab": the
// third line rhymes with the first). A target shorter than the stanza
// repeats down it; "x" is a line that rhymes with nothing.
export function schemeMisses(target: string, info: StanzaInfo): number[] {
  const misses: number[] = [];
  for (let start = 0; start < info.lines.length; start += target.length) {
    const chunk = info.lines.slice(start, start + target.length);
    const heads = new Map<string, number>();
    chunk.forEach((line, k) => {
      const want = target[k];
      if (want === "x") return;
      const head = heads.get(want);
      if (head === undefined) heads.set(want, k);
      else if (!chunk[head].letter || line.letter !== chunk[head].letter) misses.push(start + k);
    });
  }
  return misses;
}

export const RHYME_LABEL: Record<RhymeKind, string> = {
  yarim: "yarım uyak",
  tam: "tam uyak",
  zengin: "zengin uyak",
  redif: "yalnız redif",
};

// The line a target scheme asks line `index` of a stanza to rhyme with
// (itself, if it is the first of its letter).
export const rhymeHead = (target: string, index: number) => index - (index % target.length) + target.indexOf(target[index % target.length]);
