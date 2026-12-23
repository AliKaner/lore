// Game sheets a character can carry besides its story fields: a tabletop
// role-playing system's numbers (D&D 5e and 5.5e, Pathfinder 2e, Call of
// Cthulhu 7e, World of Darkness V20). The writer picks one in a corner of the
// character editor; the values live in the entity's `fields` like any other
// field, under a prefix per system, so switching sheets loses nothing. The
// server reads this file to validate, the editor to draw and to work out the
// numbers that follow from others (modifiers, bonuses, half and fifth values).

export type SheetSystem = "dnd2014" | "dnd2024" | "pf2e" | "coc7" | "wod";

// The field that holds the chosen system; unset means a story character.
export const SHEET_KEY = "sheet";

export const SHEET_SYSTEMS: { id: SheetSystem; label: string; short: string; hint: string }[] = [
  { id: "dnd2014", label: "D&D 5e (2014)", short: "D&D 5e", hint: "Irk, kişilik, ideal, bağ ve kusur" },
  { id: "dnd2024", label: "D&D 5.5e (2024)", short: "D&D 5.5e", hint: "Canlı türü, köken yeteneği ve silah ustalıkları" },
  { id: "pf2e", label: "Pathfinder 2e", short: "PF2e", hint: "Soy, miras ve yetkinlik dereceleri" },
  { id: "coc7", label: "Call of Cthulhu 7e", short: "CoC 7e", hint: "Yüzdelik beceriler, akıl sağlığı ve şans" },
  { id: "wod", label: "World of Darkness (V20)", short: "WoD", hint: "Nokta özellikler, erdemler, irade ve insanlık" },
];

export function isSheetSystem(value: unknown): value is SheetSystem {
  return SHEET_SYSTEMS.some((system) => system.id === value);
}

/* ---------- Fields ---------- */

export type SheetOption = { value: string; label: string };
export type SheetField =
  | { key: string; label: string; type: "text"; placeholder?: string }
  | { key: string; label: string; type: "longtext"; placeholder?: string }
  | { key: string; label: string; type: "number"; min: number; max: number }
  | { key: string; label: string; type: "select"; options: SheetOption[] }
  | { key: string; label: string; type: "check" }
  | { key: string; label: string; type: "dots"; max: number };

// A rated row (a skill, a save): its value field, the ability it leans on.
export type SheetRow = { field: SheetField; ability?: string };

export type SheetBlock =
  | { type: "fields"; title?: string; fields: SheetField[] }
  | { type: "abilities"; title: string; fields: SheetField[] }
  | { type: "rows"; title: string; hint?: string; rows: SheetRow[] }
  | { type: "dots"; title: string; groups: { title: string; fields: SheetField[] }[] }
  | { type: "notes"; title: string; fields: SheetField[] };

const text = (key: string, label: string, placeholder?: string): SheetField => ({ key, label, type: "text", placeholder });
const long = (key: string, label: string, placeholder?: string): SheetField => ({ key, label, type: "longtext", placeholder });
const num = (key: string, label: string, min: number, max: number): SheetField => ({ key, label, type: "number", min, max });
const check = (key: string, label: string): SheetField => ({ key, label, type: "check" });
const dots = (key: string, label: string, max = 5): SheetField => ({ key, label, type: "dots", max });
const select = (key: string, label: string, options: SheetOption[]): SheetField => ({ key, label, type: "select", options });

/* ---------- D&D 5e and 5.5e ---------- */

// Both editions share the numbers; the keys are the same so a character can
// move from one to the other.
export const DND_ABILITIES = [
  { id: "str", label: "Güç", short: "GÜÇ" },
  { id: "dex", label: "Çeviklik", short: "ÇEV" },
  { id: "con", label: "Dayanıklılık", short: "DAY" },
  { id: "int", label: "Zekâ", short: "ZEK" },
  { id: "wis", label: "Bilgelik", short: "BİL" },
  { id: "cha", label: "Karizma", short: "KAR" },
] as const;
export type DndAbility = (typeof DND_ABILITIES)[number]["id"];

export const DND_SKILLS: { id: string; label: string; ability: DndAbility }[] = [
  { id: "acrobatics", label: "Akrobasi", ability: "dex" },
  { id: "animalHandling", label: "Hayvan terbiyesi", ability: "wis" },
  { id: "arcana", label: "Gizem bilgisi", ability: "int" },
  { id: "athletics", label: "Atletizm", ability: "str" },
  { id: "deception", label: "Aldatma", ability: "cha" },
  { id: "history", label: "Tarih bilgisi", ability: "int" },
  { id: "insight", label: "Sezgi", ability: "wis" },
  { id: "intimidation", label: "Gözdağı", ability: "cha" },
  { id: "investigation", label: "Soruşturma", ability: "int" },
  { id: "medicine", label: "Tıp", ability: "wis" },
  { id: "nature", label: "Doğa", ability: "int" },
  { id: "perception", label: "Algı", ability: "wis" },
  { id: "performance", label: "Gösteri", ability: "cha" },
  { id: "persuasion", label: "İkna", ability: "cha" },
  { id: "religion", label: "Din", ability: "int" },
  { id: "sleightOfHand", label: "El çabukluğu", ability: "dex" },
  { id: "stealth", label: "Gizlenme", ability: "dex" },
  { id: "survival", label: "Hayatta kalma", ability: "wis" },
];

const DND_SKILL_LEVELS: SheetOption[] = [
  { value: "", label: "Yetkin değil" },
  { value: "1", label: "Yetkin" },
  { value: "2", label: "Uzman" },
];

const ALIGNMENTS = [
  "Kanuni iyi",
  "Tarafsız iyi",
  "Kaotik iyi",
  "Kanuni tarafsız",
  "Tarafsız",
  "Kaotik tarafsız",
  "Kanuni kötü",
  "Tarafsız kötü",
  "Kaotik kötü",
];

const SLOT_LABELS = [
  "1. seviye yuvaları",
  "2. seviye yuvaları",
  "3. seviye yuvaları",
  "4. seviye yuvaları",
  "5. seviye yuvaları",
  "6. seviye yuvaları",
  "7. seviye yuvaları",
  "8. seviye yuvaları",
  "9. seviye yuvaları",
];

function dndBlocks(edition: "2014" | "2024"): SheetBlock[] {
  return [
    {
      type: "fields",
      fields: [
        text("dnd.class", "Sınıf", "Korucu"),
        text("dnd.subclass", "Alt sınıf", "Avcı"),
        edition === "2024" ? text("dnd.species", "Canlı türü", "İnsan") : text("dnd.race", "Irk", "Yarı elf"),
        text("dnd.background", "Karakter geçmişi", "Denizci"),
        num("dnd.level", "Seviye", 1, 20),
        num("dnd.xp", "Deneyim puanı", 0, 1_000_000),
        select("dnd.alignment", "Yönelim", [{ value: "", label: "—" }, ...ALIGNMENTS.map((a) => ({ value: a, label: a }))]),
        edition === "2024" ? text("dnd.originFeat", "Köken yeteneği", "Uyanık") : text("dnd.size", "Boyut", "Orta"),
      ],
    },
    {
      type: "abilities",
      title: "Yetenek puanları",
      fields: DND_ABILITIES.map((a) => num(`dnd.${a.id}`, a.label, 1, 30)),
    },
    {
      type: "fields",
      title: "Savaş",
      fields: [
        num("dnd.ac", "Zırh sınıfı", 0, 40),
        num("dnd.initBonus", "Ek inisiyatif", -10, 20),
        text("dnd.speed", "Hız", "9 m"),
        num("dnd.hpMax", "En yüksek can", 0, 999),
        num("dnd.hp", "Şu anki can", -999, 999),
        num("dnd.hpTemp", "Geçici can", 0, 999),
        text("dnd.hitDice", "Can zarı", "5d10"),
        edition === "2024" ? check("dnd.heroicInspiration", "Kahramanca ilham") : check("dnd.inspiration", "İlham"),
        num("dnd.deathSuccess", "Ölüm kurtarması: başarı", 0, 3),
        num("dnd.deathFail", "Ölüm kurtarması: başarısızlık", 0, 3),
      ],
    },
    {
      type: "rows",
      title: "Kurtarma zarları",
      rows: DND_ABILITIES.map((a) => ({ field: check(`dnd.save.${a.id}`, a.label), ability: a.id })),
    },
    {
      type: "rows",
      title: "Beceriler",
      rows: DND_SKILLS.map((s) => ({ field: select(`dnd.skill.${s.id}`, s.label, DND_SKILL_LEVELS), ability: s.ability })),
    },
    {
      type: "fields",
      title: "Büyü",
      fields: [
        select("dnd.spellAbility", "Büyü yeteneği", [
          { value: "", label: "—" },
          { value: "int", label: "Zekâ" },
          { value: "wis", label: "Bilgelik" },
          { value: "cha", label: "Karizma" },
        ]),
        ...SLOT_LABELS.map((slotLabel, i) => num(`dnd.slots${i + 1}`, slotLabel, 0, 9)),
      ],
    },
    {
      type: "notes",
      title: "Saldırılar, büyüler ve eşya",
      fields: [
        long("dnd.attacks", "Saldırılar", "Uzun yay: +7, 1d8+4 delici"),
        ...(edition === "2024" ? [text("dnd.masteries", "Silah ustalıkları", "Uzun yay (Yavaşlat)")] : []),
        long("dnd.spells", "Büyüler"),
        long("dnd.features", "Özellikler ve yetenekler"),
        long("dnd.proficiencies", "Diller ve diğer yetkinlikler"),
        long("dnd.equipment", "Teçhizat"),
        text("dnd.coins", "Para", "12 ap, 30 gp"),
      ],
    },
    ...(edition === "2014"
      ? [
          {
            type: "notes",
            title: "Kişilik",
            fields: [
              long("dnd.traits", "Kişilik özellikleri"),
              long("dnd.ideals", "İdealler"),
              long("dnd.bonds", "Bağlar"),
              long("dnd.flaws", "Kusurlar"),
            ],
          } satisfies SheetBlock,
        ]
      : []),
  ];
}

// +2 at levels 1–4, +3 at 5–8 … +6 at 17–20.
export function dndProficiency(level: number): number {
  const l = Math.min(20, Math.max(1, Math.trunc(level) || 1));
  return 2 + Math.floor((l - 1) / 4);
}

export function dndModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

/* ---------- Pathfinder 2e ---------- */

export const PF_ABILITIES = [
  { id: "str", label: "Güç", short: "GÜÇ" },
  { id: "dex", label: "Çeviklik", short: "ÇEV" },
  { id: "con", label: "Dayanıklılık", short: "DAY" },
  { id: "int", label: "Zekâ", short: "ZEK" },
  { id: "wis", label: "Bilgelik", short: "BİL" },
  { id: "cha", label: "Karizma", short: "KAR" },
] as const;
export type PfAbility = (typeof PF_ABILITIES)[number]["id"];

const PF_RANKS: SheetOption[] = [
  { value: "", label: "Eğitimsiz" },
  { value: "2", label: "Eğitimli" },
  { value: "4", label: "Usta" },
  { value: "6", label: "Üstat" },
  { value: "8", label: "Efsanevi" },
];

export const PF_SKILLS: { id: string; label: string; ability: PfAbility }[] = [
  { id: "acrobatics", label: "Akrobasi", ability: "dex" },
  { id: "arcana", label: "Gizem bilgisi", ability: "int" },
  { id: "athletics", label: "Atletizm", ability: "str" },
  { id: "crafting", label: "Zanaat", ability: "int" },
  { id: "deception", label: "Aldatma", ability: "cha" },
  { id: "diplomacy", label: "Diplomasi", ability: "cha" },
  { id: "intimidation", label: "Gözdağı", ability: "cha" },
  { id: "medicine", label: "Tıp", ability: "wis" },
  { id: "nature", label: "Doğa", ability: "wis" },
  { id: "occultism", label: "Okültizm", ability: "int" },
  { id: "performance", label: "Gösteri", ability: "cha" },
  { id: "religion", label: "Din", ability: "wis" },
  { id: "society", label: "Toplum", ability: "int" },
  { id: "stealth", label: "Gizlenme", ability: "dex" },
  { id: "survival", label: "Hayatta kalma", ability: "wis" },
  { id: "thievery", label: "Hırsızlık", ability: "dex" },
];

const PF_BLOCKS: SheetBlock[] = [
  {
    type: "fields",
    fields: [
      text("pf.ancestry", "Soy", "İnsan"),
      text("pf.heritage", "Miras", "Çok yönlü"),
      text("pf.background", "Karakter geçmişi", "Denizci"),
      text("pf.class", "Sınıf", "Korucu"),
      num("pf.level", "Seviye", 1, 20),
      num("pf.xp", "Deneyim puanı", 0, 999),
      text("pf.size", "Boyut", "Orta"),
      text("pf.deity", "Tanrı"),
    ],
  },
  {
    type: "abilities",
    title: "Yetenek değiştiricileri",
    fields: PF_ABILITIES.map((a) => num(`pf.${a.id}`, a.label, -5, 10)),
  },
  {
    type: "fields",
    title: "Savaş",
    fields: [
      num("pf.ac", "Zırh sınıfı", 0, 60),
      num("pf.hpMax", "En yüksek can", 0, 999),
      num("pf.hp", "Şu anki can", -999, 999),
      text("pf.speed", "Hız", "25 ft"),
      num("pf.heroPoints", "Kahraman puanı", 0, 3),
      num("pf.dying", "Ölmek üzere", 0, 4),
      num("pf.wounded", "Yaralı", 0, 4),
      select("pf.classDcAbility", "Sınıf ZD yeteneği", [{ value: "", label: "—" }, ...PF_ABILITIES.map((a) => ({ value: a.id, label: a.label }))]),
      select("pf.classDc", "Sınıf ZD yetkinliği", PF_RANKS),
    ],
  },
  {
    type: "rows",
    title: "Algı ve kurtarmalar",
    rows: [
      { field: select("pf.perception", "Algı", PF_RANKS), ability: "wis" },
      { field: select("pf.fortitude", "Dayanıklılık kurtarması", PF_RANKS), ability: "con" },
      { field: select("pf.reflex", "Refleks kurtarması", PF_RANKS), ability: "dex" },
      { field: select("pf.will", "İrade kurtarması", PF_RANKS), ability: "wis" },
    ],
  },
  {
    type: "rows",
    title: "Beceriler",
    hint: "Yetkinlik bonusu: derece + seviye; eğitimsizken 0",
    rows: PF_SKILLS.map((s) => ({ field: select(`pf.skill.${s.id}`, s.label, PF_RANKS), ability: s.ability })),
  },
  {
    type: "notes",
    title: "Yetenekler, saldırılar ve eşya",
    fields: [
      long("pf.lore", "Bilgi (Lore) becerileri", "Denizcilik bilgisi: Eğitimli"),
      long("pf.feats", "Soy, sınıf, genel ve beceri yetenekleri"),
      long("pf.attacks", "Saldırılar"),
      long("pf.spells", "Büyüler ve odak"),
      long("pf.equipment", "Eşya ve yük"),
      long("pf.languages", "Diller"),
    ],
  },
];

export function pfProficiency(rank: number, level: number): number {
  return rank > 0 ? rank + Math.min(20, Math.max(1, Math.trunc(level) || 1)) : 0;
}

/* ---------- Call of Cthulhu 7e ---------- */

export const COC_CHARACTERISTICS = [
  { id: "str", label: "Güç", short: "GÜÇ" },
  { id: "con", label: "Dayanıklılık", short: "DAY" },
  { id: "siz", label: "Boyut", short: "BOY" },
  { id: "dex", label: "Çeviklik", short: "ÇEV" },
  { id: "app", label: "Görünüş", short: "GÖR" },
  { id: "int", label: "Zekâ", short: "ZEK" },
  { id: "pow", label: "İrade gücü", short: "İRA" },
  { id: "edu", label: "Eğitim", short: "EĞİ" },
] as const;

// The skills of the investigator sheet, with their base chance.
export const COC_SKILLS: { id: string; label: string; base: string }[] = [
  { id: "accounting", label: "Muhasebe", base: "5" },
  { id: "anthropology", label: "Antropoloji", base: "1" },
  { id: "appraise", label: "Değer biçme", base: "5" },
  { id: "archaeology", label: "Arkeoloji", base: "1" },
  { id: "art", label: "Sanat ve zanaat", base: "5" },
  { id: "charm", label: "Cazibe", base: "15" },
  { id: "climb", label: "Tırmanma", base: "20" },
  { id: "creditRating", label: "Kredi itibarı", base: "0" },
  { id: "cthulhuMythos", label: "Cthulhu Mitolojisi", base: "0" },
  { id: "disguise", label: "Kılık değiştirme", base: "5" },
  { id: "dodge", label: "Kaçınma", base: "ÇEV/2" },
  { id: "driveAuto", label: "Araba sürme", base: "20" },
  { id: "elecRepair", label: "Elektrik tamiri", base: "10" },
  { id: "fastTalk", label: "Laf ebeliği", base: "5" },
  { id: "fightingBrawl", label: "Dövüş (yumruk)", base: "25" },
  { id: "firearmsHandgun", label: "Ateşli silah (tabanca)", base: "20" },
  { id: "firearmsRifle", label: "Ateşli silah (tüfek)", base: "25" },
  { id: "firstAid", label: "İlk yardım", base: "30" },
  { id: "history", label: "Tarih bilgisi", base: "5" },
  { id: "intimidate", label: "Gözdağı", base: "15" },
  { id: "jump", label: "Atlama", base: "20" },
  { id: "languageOther", label: "Yabancı dil", base: "1" },
  { id: "languageOwn", label: "Ana dil", base: "EĞİ" },
  { id: "law", label: "Hukuk", base: "5" },
  { id: "libraryUse", label: "Kütüphane kullanımı", base: "20" },
  { id: "listen", label: "Dinleme", base: "20" },
  { id: "locksmith", label: "Çilingirlik", base: "1" },
  { id: "mechRepair", label: "Mekanik tamir", base: "10" },
  { id: "medicine", label: "Tıp", base: "1" },
  { id: "naturalWorld", label: "Doğa bilgisi", base: "10" },
  { id: "navigate", label: "Yön bulma", base: "10" },
  { id: "occult", label: "Okültizm", base: "5" },
  { id: "persuade", label: "İkna", base: "10" },
  { id: "pilot", label: "Pilotluk", base: "1" },
  { id: "psychoanalysis", label: "Psikanaliz", base: "1" },
  { id: "psychology", label: "Psikoloji", base: "10" },
  { id: "ride", label: "Binicilik", base: "5" },
  { id: "science", label: "Bilim", base: "1" },
  { id: "sleightOfHand", label: "El çabukluğu", base: "10" },
  { id: "spotHidden", label: "Gözlem", base: "25" },
  { id: "stealth", label: "Gizlenme", base: "20" },
  { id: "survival", label: "Hayatta kalma", base: "10" },
  { id: "swim", label: "Yüzme", base: "20" },
  { id: "throw", label: "Fırlatma", base: "20" },
  { id: "track", label: "İz sürme", base: "10" },
];

const COC_BLOCKS: SheetBlock[] = [
  {
    type: "fields",
    fields: [
      text("coc.occupation", "Meslek", "Fener bekçisi"),
      num("coc.age", "Yaş", 15, 120),
      text("coc.era", "Dönem", "1920'ler"),
      text("coc.residence", "Yaşadığı yer", "Arkham"),
      text("coc.birthplace", "Doğum yeri", "Kingsport"),
    ],
  },
  {
    type: "abilities",
    title: "Özellikler",
    fields: COC_CHARACTERISTICS.map((c) => num(`coc.${c.id}`, c.label, 0, 99)),
  },
  {
    type: "fields",
    title: "Durum",
    fields: [
      num("coc.hp", "Şu anki can", -99, 99),
      num("coc.san", "Şu anki akıl sağlığı", 0, 99),
      num("coc.luck", "Şans", 0, 99),
      num("coc.mp", "Şu anki büyü puanı", 0, 99),
      check("coc.majorWound", "Ağır yara"),
      check("coc.tempInsane", "Geçici delilik"),
      check("coc.indefInsane", "Süresiz delilik"),
    ],
  },
  {
    type: "rows",
    title: "Beceriler",
    hint: "Yüzde değeri; yarısı ve beşte biri kendiliğinden",
    rows: COC_SKILLS.map((s) => ({ field: num(`coc.skill.${s.id}`, s.label, 0, 99) })),
  },
  {
    type: "notes",
    title: "Silahlar, eşya ve geçmiş",
    fields: [
      long("coc.weapons", "Silahlar"),
      long("coc.gear", "Eşya ve varlıklar"),
      long("coc.backstory", "Kişisel açıklama, inançlar ve önemli kişiler"),
      long("coc.encounters", "Garip varlıklarla karşılaşmalar"),
    ],
  },
];

// Damage bonus and build from STR + SIZ (the keeper's table).
export function cocDamage(str: number, siz: number): { bonus: string; build: number } {
  const sum = str + siz;
  if (sum <= 64) return { bonus: "-2", build: -2 };
  if (sum <= 84) return { bonus: "-1", build: -1 };
  if (sum <= 124) return { bonus: "0", build: 0 };
  if (sum <= 164) return { bonus: "+1D4", build: 1 };
  if (sum <= 204) return { bonus: "+1D6", build: 2 };
  const extra = Math.floor((sum - 205) / 80) + 2;
  return { bonus: `+${extra}D6`, build: extra + 1 };
}

export function cocMove(str: number, dex: number, siz: number): number {
  if (str < siz && dex < siz) return 7;
  if (str > siz && dex > siz) return 9;
  return 8;
}

/* ---------- World of Darkness (V20) ---------- */

const WOD_BLOCKS: SheetBlock[] = [
  {
    type: "fields",
    fields: [
      text("wod.clan", "Klan", "Gangrel"),
      text("wod.concept", "Konsept", "Fener bekçisi"),
      text("wod.nature", "Doğa", "Yalnız"),
      text("wod.demeanor", "Tavır", "Gözlemci"),
      text("wod.sire", "Yaratıcısı", "—"),
      num("wod.generation", "Kuşak", 3, 15),
      text("wod.chronicle", "Kronik", "Liman geceleri"),
    ],
  },
  {
    type: "dots",
    title: "Nitelikler",
    groups: [
      { title: "Fiziksel", fields: [dots("wod.strength", "Güç"), dots("wod.dexterity", "Çeviklik"), dots("wod.stamina", "Dayanıklılık")] },
      { title: "Sosyal", fields: [dots("wod.charisma", "Karizma"), dots("wod.manipulation", "Manipülasyon"), dots("wod.appearance", "Görünüş")] },
      { title: "Zihinsel", fields: [dots("wod.perception", "Algılama"), dots("wod.intelligence", "Zekâ"), dots("wod.wits", "Uyanıklık")] },
    ],
  },
  {
    type: "dots",
    title: "Yetenekler",
    groups: [
      {
        title: "Becerikler",
        fields: [
          dots("wod.alertness", "Tetiktelik"),
          dots("wod.athletics", "Atletizm"),
          dots("wod.awareness", "Farkındalık"),
          dots("wod.brawl", "Dövüş"),
          dots("wod.empathy", "Empati"),
          dots("wod.expression", "İfade"),
          dots("wod.intimidation", "Gözdağı"),
          dots("wod.leadership", "Liderlik"),
          dots("wod.streetwise", "Sokak bilgisi"),
          dots("wod.subterfuge", "Hile"),
        ],
      },
      {
        title: "Beceriler",
        fields: [
          dots("wod.animalKen", "Hayvan sezgisi"),
          dots("wod.crafts", "Zanaat"),
          dots("wod.drive", "Sürüş"),
          dots("wod.etiquette", "Görgü"),
          dots("wod.firearms", "Ateşli silahlar"),
          dots("wod.larceny", "Hırsızlık"),
          dots("wod.melee", "Yakın dövüş"),
          dots("wod.performance", "Gösteri"),
          dots("wod.stealth", "Gizlenme"),
          dots("wod.survival", "Hayatta kalma"),
        ],
      },
      {
        title: "Bilgiler",
        fields: [
          dots("wod.academics", "Akademi"),
          dots("wod.computer", "Bilgisayar"),
          dots("wod.finance", "Finans"),
          dots("wod.investigation", "Soruşturma"),
          dots("wod.law", "Hukuk"),
          dots("wod.medicine", "Tıp"),
          dots("wod.occult", "Okültizm"),
          dots("wod.politics", "Politika"),
          dots("wod.science", "Bilim"),
          dots("wod.technology", "Teknoloji"),
        ],
      },
    ],
  },
  {
    type: "dots",
    title: "Erdemler ve yol",
    groups: [
      { title: "Erdemler", fields: [dots("wod.conscience", "Vicdan"), dots("wod.selfControl", "Öz denetim"), dots("wod.courage", "Cesaret")] },
      { title: "Yol", fields: [dots("wod.humanity", "İnsanlık", 10), dots("wod.willpower", "İrade", 10), dots("wod.willpowerSpent", "Harcanan irade", 10)] },
    ],
  },
  {
    type: "fields",
    title: "Durum",
    fields: [
      num("wod.bloodPool", "Kan havuzu", 0, 50),
      select("wod.health", "Sağlık", [
        { value: "", label: "Sağlam" },
        { value: "1", label: "Hırpalanmış" },
        { value: "2", label: "Yaralı" },
        { value: "3", label: "Hafif yaralı" },
        { value: "4", label: "Ağır yaralı" },
        { value: "5", label: "Örselenmiş" },
        { value: "6", label: "Sakat" },
        { value: "7", label: "Aciz" },
      ]),
      num("wod.experience", "Deneyim", 0, 9999),
    ],
  },
  {
    type: "notes",
    title: "Disiplinler, arka planlar ve diğerleri",
    fields: [
      long("wod.disciplines", "Disiplinler", "Hayvanlıklar ●●, Direnç ●"),
      long("wod.backgrounds", "Arka planlar", "Sürü ●●, Sığınak ●"),
      long("wod.merits", "Artılar ve eksiler"),
      long("wod.gear", "Teçhizat"),
    ],
  },
];

/* ---------- The catalog ---------- */

export const SHEET_BLOCKS: Record<SheetSystem, SheetBlock[]> = {
  dnd2014: dndBlocks("2014"),
  dnd2024: dndBlocks("2024"),
  pf2e: PF_BLOCKS,
  coc7: COC_BLOCKS,
  wod: WOD_BLOCKS,
};

export function sheetFields(system: SheetSystem): SheetField[] {
  return SHEET_BLOCKS[system].flatMap((block) => {
    if (block.type === "rows") return block.rows.map((row) => row.field);
    if (block.type === "dots") return block.groups.flatMap((group) => group.fields);
    return block.fields;
  });
}

// Every sheet field by key, across the systems (the D&D editions share keys).
const ALL_FIELDS = new Map<string, SheetField>();
for (const system of SHEET_SYSTEMS) {
  for (const field of sheetFields(system.id)) ALL_FIELDS.set(field.key, field);
}

export function sheetField(key: string): SheetField | undefined {
  return ALL_FIELDS.get(key);
}

export function sheetValueKeys(): Map<string, "text" | "longtext"> {
  const keys = new Map<string, "text" | "longtext">([[SHEET_KEY, "text"]]);
  for (const [key, field] of ALL_FIELDS) keys.set(key, field.type === "longtext" ? "longtext" : "text");
  return keys;
}

export function isSheetKey(key: string): boolean {
  return key === SHEET_KEY || ALL_FIELDS.has(key);
}

// Why a value can't be stored in a sheet field, or null when it can. The
// value is already trimmed and not empty.
export function sheetValueError(key: string, value: string): string | null {
  if (key === SHEET_KEY) return isSheetSystem(value) ? null : "Bilinmeyen bir karakter sayfası.";
  const field = ALL_FIELDS.get(key);
  if (!field) return null;
  switch (field.type) {
    case "number": {
      if (!/^-?\d+$/u.test(value)) return "Bu alan bir tam sayı olmalı.";
      const n = Number(value);
      return n < field.min || n > field.max ? "Bu sayı izin verilen aralığın dışında." : null;
    }
    case "dots": {
      if (!/^\d+$/u.test(value)) return "Bu alan bir tam sayı olmalı.";
      return Number(value) > field.max ? "Bu sayı izin verilen aralığın dışında." : null;
    }
    case "check":
      return value === "1" ? null : "Bu alan yalnızca işaretlenebilir.";
    case "select":
      return field.options.some((option) => option.value === value) ? null : "Bu seçenek bu alanda yok.";
    default:
      return null;
  }
}

// A field's number, or the fallback when it is empty or not a number.
export function sheetNumber(fields: Record<string, string | undefined>, key: string, fallback = 0): number {
  const raw = fields[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export function signed(n: number): string {
  return n >= 0 ? `+${n}` : `−${Math.abs(n)}`;
}

/* ---------- Numbers that follow from others ---------- */

type Values = Record<string, string | undefined>;

// What a rated row adds to a roll: a D&D save or skill, a Pathfinder save or
// skill. Call of Cthulhu skills are percentages and carry no bonus.
export function rowBonus(system: SheetSystem, row: SheetRow, values: Values): number | null {
  if (system === "dnd2014" || system === "dnd2024") {
    const mod = dndModifier(sheetNumber(values, `dnd.${row.ability}`, 10));
    const prof = dndProficiency(sheetNumber(values, "dnd.level", 1));
    const level = row.field.type === "check" ? (values[row.field.key] === "1" ? 1 : 0) : sheetNumber(values, row.field.key, 0);
    return mod + prof * level;
  }
  if (system === "pf2e") {
    const mod = sheetNumber(values, `pf.${row.ability}`, 0);
    return mod + pfProficiency(sheetNumber(values, row.field.key, 0), sheetNumber(values, "pf.level", 1));
  }
  return null;
}

const WOD_BLOOD_POOL: Record<number, number> = { 3: 100, 4: 50, 5: 40, 6: 30, 7: 20, 8: 15, 9: 14, 10: 13, 11: 12, 12: 11, 13: 10, 14: 10, 15: 10 };

// Shown instead of a figure whose inputs aren't filled in yet.
export const UNKNOWN = "—";

// The figures a sheet works out for the writer, in reading order. A figure
// whose inputs are still empty reads "—" rather than a made-up number.
export function sheetSummary(system: SheetSystem, values: Values): { label: string; value: string }[] {
  const has = (...keys: string[]) => keys.every((key) => (values[key] ?? "").trim() !== "");
  const when = (ok: boolean, value: () => string) => (ok ? value() : UNKNOWN);
  if (system === "dnd2014" || system === "dnd2024") {
    const level = sheetNumber(values, "dnd.level", 1);
    const prof = dndProficiency(level);
    const mod = (id: string) => dndModifier(sheetNumber(values, `dnd.${id}`, 10));
    const perceptionLevel = sheetNumber(values, "dnd.skill.perception", 0);
    const out = [
      { label: "Yetkinlik bonusu", value: signed(prof) },
      { label: "İnisiyatif", value: when(has("dnd.dex"), () => signed(mod("dex") + sheetNumber(values, "dnd.initBonus", 0))) },
      { label: "Pasif algı", value: when(has("dnd.wis"), () => String(10 + mod("wis") + prof * perceptionLevel)) },
    ];
    const spell = values["dnd.spellAbility"];
    if (spell) {
      out.push({ label: "Büyü kurtarma ZD", value: when(has(`dnd.${spell}`), () => String(8 + prof + mod(spell))) });
      out.push({ label: "Büyü saldırısı", value: when(has(`dnd.${spell}`), () => signed(prof + mod(spell))) });
    }
    return out;
  }
  if (system === "pf2e") {
    const level = sheetNumber(values, "pf.level", 1);
    const out = [{ label: "Algı", value: when(has("pf.wis"), () => signed(sheetNumber(values, "pf.wis", 0) + pfProficiency(sheetNumber(values, "pf.perception", 0), level))) }];
    const ability = values["pf.classDcAbility"];
    if (ability) {
      out.push({ label: "Sınıf ZD", value: when(has(`pf.${ability}`), () => String(10 + sheetNumber(values, `pf.${ability}`, 0) + pfProficiency(sheetNumber(values, "pf.classDc", 0), level))) });
    }
    return out;
  }
  if (system === "coc7") {
    const n = (id: string) => sheetNumber(values, `coc.${id}`, 0);
    const damage = cocDamage(n("str"), n("siz"));
    const body = has("coc.str", "coc.siz");
    return [
      { label: "En yüksek can", value: when(has("coc.con", "coc.siz"), () => String(Math.floor((n("con") + n("siz")) / 10))) },
      { label: "Başlangıç akıl sağlığı", value: when(has("coc.pow"), () => String(n("pow"))) },
      { label: "En yüksek akıl sağlığı", value: String(99 - sheetNumber(values, "coc.skill.cthulhuMythos", 0)) },
      { label: "En yüksek büyü puanı", value: when(has("coc.pow"), () => String(Math.floor(n("pow") / 5))) },
      { label: "Hasar bonusu", value: when(body, () => damage.bonus) },
      { label: "Beden yapısı", value: when(body, () => signed(damage.build)) },
      { label: "Hareket", value: when(has("coc.str", "coc.dex", "coc.siz"), () => String(cocMove(n("str"), n("dex"), n("siz")))) },
      { label: "Kaçınma tabanı", value: when(has("coc.dex"), () => String(Math.floor(n("dex") / 2))) },
    ];
  }
  const generation = sheetNumber(values, "wod.generation", 13);
  return [
    { label: "Kan havuzu üst sınırı", value: when(has("wod.generation"), () => String(WOD_BLOOD_POOL[generation] ?? 10)) },
    { label: "Kalan irade", value: String(Math.max(0, sheetNumber(values, "wod.willpower", 0) - sheetNumber(values, "wod.willpowerSpent", 0))) },
  ];
}
