import { heard, rhymeOf, strong, type Lang } from "@/lib/poetry";

// Rhyme suggestions: words from the language's own word list (most common
// first) that rhyme with a line's ending, by the same ear the poetry aid
// uses to tint rhymes.

const LETTERS = /\p{L}+$/u;

// The last word of a line, lowered, or "" if it has none.
export function endingWord(lang: Lang, line: string) {
  return (LETTERS.exec(line.trim().replace(/[^\p{L}]+$/u, ""))?.[0] ?? "").toLocaleLowerCase(lang === "tr" ? "tr-TR" : "en-US");
}

export function rhymesFor(lang: Lang, word: string, words: Iterable<string>, limit = 24): string[] {
  const base = word.toLocaleLowerCase(lang === "tr" ? "tr-TR" : "en-US");
  if ([...base].length < 2) return [];
  const sounding = heard(lang, base);
  const tail = sounding.slice(-2);
  const found: string[] = [];
  for (const candidate of words) {
    if (candidate === base || candidate.length < 3 || !heard(lang, candidate).endsWith(tail)) continue;
    // A suggestion has to rhyme, not just share a suffix or the whole word.
    const rhyme = rhymeOf(lang, base, candidate);
    if (!rhyme || !strong(rhyme) || rhyme.kind === "redif") continue;
    found.push(candidate);
    if (found.length >= limit) break;
  }
  return found;
}

// Which earlier lines of a stanza the line being written should rhyme
// with, nearest first. With a target scheme ("abab") they are the lines of
// the same letter before it; without one, the lines just above.
export function rhymePartners(index: number, target: string | null): number[] {
  if (index <= 0) return [];
  if (!target) return Array.from({ length: Math.min(index, 3) }, (_, k) => index - 1 - k);
  const size = target.length;
  const start = index - (index % size);
  const want = target[index - start];
  if (want === "x") return [];
  const partners: number[] = [];
  for (let k = index - 1; k >= start; k--) if (target[k - start] === want) partners.push(k);
  return partners;
}
