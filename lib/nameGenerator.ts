// Two ways to find a name for a character: pick one from a real-language
// pack, or invent one from pronounceable pieces (syllables built from a
// vowel/consonant set, optionally wrapped in a prefix/middle/suffix the
// writer supplies). Presets are just pre-filled invented-name rules.

export type Gender = "f" | "m";

export type NameRules = {
  vowels: string[];
  consonants: string[];
  prefixes: string[];
  middles: string[];
  suffixes: string[];
  minSyllables: number;
  maxSyllables: number;
};

export const DEFAULT_VOWELS = ["a", "e", "i", "o", "u"];
export const DEFAULT_CONSONANTS = [
  "b", "c", "d", "f", "g", "h", "j", "k", "l", "m", "n", "p", "r", "s", "t", "v", "y", "z",
];

export const DEFAULT_RULES: NameRules = {
  vowels: DEFAULT_VOWELS,
  consonants: DEFAULT_CONSONANTS,
  prefixes: [],
  middles: [],
  suffixes: [],
  minSyllables: 2,
  maxSyllables: 3,
};

// One mixed list the writer types, using the shape they already reached
// for ("-lr -tr -hen -han me-"): a trailing dash marks a prefix, a leading
// dash a suffix, dashes on both sides a middle piece; no dash at all means
// it can land in any of the three spots.
export function parseAffixList(input: string): { prefixes: string[]; middles: string[]; suffixes: string[] } {
  const prefixes: string[] = [];
  const middles: string[] = [];
  const suffixes: string[] = [];
  for (const raw of input.split(/[,\s]+/)) {
    if (!raw) continue;
    const leading = raw.startsWith("-");
    const trailing = raw.endsWith("-") && raw.length > 1;
    const bare = raw.replace(/^-+/, "").replace(/-+$/, "");
    if (!bare) continue;
    if (leading && trailing) middles.push(bare);
    else if (trailing) prefixes.push(bare);
    else if (leading) suffixes.push(bare);
    else {
      prefixes.push(bare);
      middles.push(bare);
      suffixes.push(bare);
    }
  }
  return { prefixes, middles, suffixes };
}

function capitalize(name: string): string {
  return name.length === 0 ? name : name[0].toLocaleUpperCase("tr-TR") + name.slice(1);
}

function pick<T>(pool: T[], rand: () => number): T {
  return pool[Math.floor(rand() * pool.length)];
}

// A pronounceable core: alternating consonant/vowel syllables, from
// whatever pools the rules give — which may hold digraphs ("th", "zz") or
// characters outside the usual alphabet, not just single plain letters.
function syllableCore(rules: NameRules, rand: () => number, syllables: number): string {
  let out = "";
  for (let i = 0; i < syllables; i++) {
    out += pick(rules.consonants, rand) + pick(rules.vowels, rand);
  }
  return out;
}

export function generateName(rules: NameRules, rand: () => number = Math.random): string {
  const vowels = rules.vowels.length > 0 ? rules.vowels : DEFAULT_VOWELS;
  const consonants = rules.consonants.length > 0 ? rules.consonants : DEFAULT_CONSONANTS;
  const min = Math.max(1, Math.min(rules.minSyllables, rules.maxSyllables));
  const max = Math.max(min, rules.maxSyllables);
  const syllables = min + Math.floor(rand() * (max - min + 1));

  let name = syllableCore({ ...rules, vowels, consonants }, rand, syllables);
  if (rules.middles.length > 0 && rand() < 0.5) {
    const at = Math.ceil(name.length / 2);
    name = name.slice(0, at) + pick(rules.middles, rand) + name.slice(at);
  }
  if (rules.prefixes.length > 0) name = pick(rules.prefixes, rand) + name;
  if (rules.suffixes.length > 0) name = name + pick(rules.suffixes, rand);
  return capitalize(name);
}

export function generateNames(rules: NameRules, count: number, rand: () => number = Math.random): string[] {
  const names = new Set<string>();
  // A little slack over `count` attempts absorbs duplicate collisions
  // without looping forever when the rules only allow a handful of names.
  for (let i = 0; i < count * 6 && names.size < count; i++) names.add(generateName(rules, rand));
  return Array.from(names);
}

export type Preset = { id: string; label: string; rules: NameRules };

// Each preset is just a themed rule set — the same engine, different pools.
export const PRESETS: Preset[] = [
  {
    id: "cthulhu",
    label: "Cthulhu",
    rules: {
      vowels: ["a", "o", "u", "y", "ai", "ua"],
      consonants: ["gh", "kh", "th", "zz", "shk", "x", "g", "n", "r", "v", "q", "'"],
      prefixes: ["cth", "y", "shub", "n'"],
      middles: ["gg", "'", "th"],
      suffixes: ["oth", "ygg", "ul", "thu", "ath"],
      minSyllables: 2,
      maxSyllables: 4,
    },
  },
  {
    id: "dark",
    label: "Karanlık",
    rules: {
      vowels: ["a", "o", "u", "i"],
      consonants: ["k", "r", "v", "z", "th", "sh", "d", "g", "n", "m"],
      prefixes: ["mor", "nav", "vel", "dra"],
      middles: ["gr", "sh", "n"],
      suffixes: ["noir", "vex", "dra", "ok", "ash"],
      minSyllables: 2,
      maxSyllables: 3,
    },
  },
  {
    id: "light",
    label: "Aydınlık",
    rules: {
      vowels: ["a", "e", "i", "ia", "ae"],
      consonants: ["l", "m", "n", "s", "r", "v", "y"],
      prefixes: ["el", "ly", "ser", "ava"],
      middles: ["l", "n", "r"],
      suffixes: ["iel", "lyn", "ara", "ion", "elle"],
      minSyllables: 2,
      maxSyllables: 3,
    },
  },
  {
    id: "warrior",
    label: "Savaşçı",
    rules: {
      vowels: ["a", "o", "u"],
      consonants: ["g", "k", "r", "d", "th", "b", "v", "kr", "gr"],
      prefixes: ["bor", "grim", "kor", "thor"],
      middles: ["g", "k", "d"],
      suffixes: ["gar", "dur", "khan", "ok", "ras"],
      minSyllables: 2,
      maxSyllables: 3,
    },
  },
  {
    id: "noble",
    label: "Asil",
    rules: {
      vowels: ["a", "e", "i", "o"],
      consonants: ["l", "r", "v", "d", "s", "n", "m"],
      prefixes: ["al", "de", "ver", "lor"],
      middles: ["l", "r", "n"],
      suffixes: ["ian", "elle", "dor", "mont", "ine"],
      minSyllables: 2,
      maxSyllables: 4,
    },
  },
  {
    id: "fishlike",
    label: "Balığımsı",
    rules: {
      vowels: ["a", "o", "u", "ua", "oo"],
      consonants: ["gl", "bl", "fl", "sl", "p", "b", "m", "s"],
      prefixes: ["glu", "blo", "flu", "sal"],
      middles: ["bl", "gl", "m"],
      suffixes: ["fin", "gul", "osh", "ub", "mer"],
      minSyllables: 2,
      maxSyllables: 3,
    },
  },
  {
    id: "alien",
    label: "Uzaylı",
    rules: {
      vowels: ["a", "e", "i", "o", "u", "y", "'"],
      consonants: ["x", "z", "q", "k", "v", "zx", "qu", "'"],
      prefixes: ["xa", "zy", "qu'", "vex"],
      middles: ["x", "z", "'"],
      suffixes: ["ix", "on", "ar", "yx", "zar"],
      minSyllables: 2,
      maxSyllables: 3,
    },
  },
];

// Common first names, English and Turkish — a small real-language pack
// alongside the invented-name engine above.
export const EN_NAMES: { name: string; gender: Gender }[] = [
  { name: "Olivia", gender: "f" }, { name: "Emma", gender: "f" }, { name: "Charlotte", gender: "f" },
  { name: "Amelia", gender: "f" }, { name: "Sophia", gender: "f" }, { name: "Isabella", gender: "f" },
  { name: "Ava", gender: "f" }, { name: "Mia", gender: "f" }, { name: "Evelyn", gender: "f" },
  { name: "Harper", gender: "f" }, { name: "Grace", gender: "f" }, { name: "Chloe", gender: "f" },
  { name: "Ella", gender: "f" }, { name: "Scarlett", gender: "f" }, { name: "Victoria", gender: "f" },
  { name: "Aria", gender: "f" }, { name: "Luna", gender: "f" }, { name: "Penelope", gender: "f" },
  { name: "Layla", gender: "f" }, { name: "Nora", gender: "f" }, { name: "Hannah", gender: "f" },
  { name: "Lily", gender: "f" }, { name: "Zoey", gender: "f" }, { name: "Stella", gender: "f" },
  { name: "Audrey", gender: "f" }, { name: "Claire", gender: "f" }, { name: "Eleanor", gender: "f" },
  { name: "Violet", gender: "f" }, { name: "Hazel", gender: "f" }, { name: "Ruby", gender: "f" },
  { name: "Liam", gender: "m" }, { name: "Noah", gender: "m" }, { name: "Oliver", gender: "m" },
  { name: "James", gender: "m" }, { name: "Elijah", gender: "m" }, { name: "William", gender: "m" },
  { name: "Henry", gender: "m" }, { name: "Lucas", gender: "m" }, { name: "Benjamin", gender: "m" },
  { name: "Theodore", gender: "m" }, { name: "Jack", gender: "m" }, { name: "Levi", gender: "m" },
  { name: "Alexander", gender: "m" }, { name: "Jackson", gender: "m" }, { name: "Mateo", gender: "m" },
  { name: "Daniel", gender: "m" }, { name: "Michael", gender: "m" }, { name: "Samuel", gender: "m" },
  { name: "Sebastian", gender: "m" }, { name: "David", gender: "m" }, { name: "Joseph", gender: "m" },
  { name: "Owen", gender: "m" }, { name: "Wyatt", gender: "m" }, { name: "John", gender: "m" },
  { name: "Luke", gender: "m" }, { name: "Jack", gender: "m" }, { name: "Dylan", gender: "m" },
  { name: "Gabriel", gender: "m" }, { name: "Anthony", gender: "m" }, { name: "Isaac", gender: "m" },
  { name: "Grayson", gender: "m" },
];

export const TR_NAMES: { name: string; gender: Gender }[] = [
  { name: "Zeynep", gender: "f" }, { name: "Elif", gender: "f" }, { name: "Defne", gender: "f" },
  { name: "Asel", gender: "f" }, { name: "Ece", gender: "f" }, { name: "Azra", gender: "f" },
  { name: "Ela", gender: "f" }, { name: "Nisa", gender: "f" }, { name: "Yağmur", gender: "f" },
  { name: "Melis", gender: "f" }, { name: "Selin", gender: "f" }, { name: "Duru", gender: "f" },
  { name: "Lina", gender: "f" }, { name: "İpek", gender: "f" }, { name: "Mira", gender: "f" },
  { name: "Ceren", gender: "f" }, { name: "Derin", gender: "f" }, { name: "Nehir", gender: "f" },
  { name: "Aslı", gender: "f" }, { name: "Bahar", gender: "f" }, { name: "Gökçe", gender: "f" },
  { name: "İrem", gender: "f" }, { name: "Naz", gender: "f" }, { name: "Sude", gender: "f" },
  { name: "Yasemin", gender: "f" }, { name: "Çağla", gender: "f" }, { name: "Dilara", gender: "f" },
  { name: "Esra", gender: "f" }, { name: "Gül", gender: "f" }, { name: "Hilal", gender: "f" },
  { name: "Mehmet", gender: "m" }, { name: "Emir", gender: "m" }, { name: "Yusuf", gender: "m" },
  { name: "Mert", gender: "m" }, { name: "Arda", gender: "m" }, { name: "Kerem", gender: "m" },
  { name: "Can", gender: "m" }, { name: "Efe", gender: "m" }, { name: "Berk", gender: "m" },
  { name: "Kaan", gender: "m" }, { name: "Alp", gender: "m" }, { name: "Deniz", gender: "m" },
  { name: "Ege", gender: "m" }, { name: "Barış", gender: "m" }, { name: "Burak", gender: "m" },
  { name: "Cem", gender: "m" }, { name: "Emre", gender: "m" }, { name: "Onur", gender: "m" },
  { name: "Ozan", gender: "m" }, { name: "Selim", gender: "m" }, { name: "Taha", gender: "m" },
  { name: "Umut", gender: "m" }, { name: "Yiğit", gender: "m" }, { name: "Atlas", gender: "m" },
  { name: "Çınar", gender: "m" }, { name: "Doruk", gender: "m" }, { name: "Eren", gender: "m" },
  { name: "Fırat", gender: "m" }, { name: "Görkem", gender: "m" }, { name: "Mete", gender: "m" },
];

export type LanguagePack = "en" | "tr";

export function namesFromPack(pack: LanguagePack, gender: Gender | "all", count: number, rand: () => number = Math.random): string[] {
  const source = pack === "en" ? EN_NAMES : TR_NAMES;
  const pool = (gender === "all" ? source : source.filter((n) => n.gender === gender)).map((n) => n.name);
  const names = new Set<string>();
  for (let i = 0; i < count * 6 && names.size < count && names.size < pool.length; i++) names.add(pick(pool, rand));
  return Array.from(names);
}
