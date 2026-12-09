import { afterEach, describe, expect, test, vi } from "vitest";
import { ENTITY_KINDS } from "@/convex/entityKinds";
import { KINDS } from "@/lib/writingKinds";
import { HELP_CATEGORIES } from "@/lib/helpGuide";
import { translate } from "@/lib/translate";
import type { Locale } from "@/lib/locale";

// The hooks run as plain functions: useMemo computes at once and useI18n
// returns whatever `i18n` currently holds.
const i18n: { locale: Locale; t: (text: string) => string } = { locale: "en", t: (text) => text };
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useMemo: (fn: () => unknown) => fn() }));
vi.mock("@/lib/i18n", async () => ({
  intlLocale: (await import("@/lib/translate")).intlLocale,
  useI18n: () => i18n,
}));

import { todayTitle, useEntityKinds, useHelpGuide, useKindConfig, useWritingKinds } from "@/lib/localized";

// Every string that is shown to a reader goes through `t`. Marking each call
// finds any text field the localizer forgets (a field added to a config
// later, say): it would come out unmarked.
const MARK = "\u00ab";
const mark = (text: string) => `${MARK}${text}`;
// Fields that are identifiers, not text.
const STRUCTURAL = new Set(["id", "key", "type", "slug", "glyph", "href", "kinds", "multiple", "folded", "datedTitle", "markStyle", "style", "icon"]);

function unmarkedTexts(value: unknown, path = "", out: string[] = []) {
  if (typeof value === "string") {
    if (!value.startsWith(MARK)) out.push(`${path}: ${value}`);
  } else if (Array.isArray(value)) value.forEach((v, i) => unmarkedTexts(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) if (!STRUCTURAL.has(key)) unmarkedTexts(inner, `${path}.${key}`, out);
  }
  return out;
}

afterEach(() => {
  i18n.locale = "en";
  i18n.t = (text) => text;
  vi.useRealTimers();
});

describe("localized kind configs", () => {
  test("every text of every writing kind goes through t", () => {
    i18n.t = mark;
    for (const [kind, cfg] of Object.entries(useWritingKinds())) {
      expect(unmarkedTexts(cfg, kind)).toEqual([]);
    }
  });

  test("every text of every entity kind (sections, fields, placeholders, suggestions, link reverses) goes through t", () => {
    i18n.t = mark;
    for (const [kind, cfg] of Object.entries(useEntityKinds())) {
      expect(unmarkedTexts(cfg, kind), kind).toEqual([]);
    }
  });

  test("every text of the help guide goes through t, and links stay put", () => {
    i18n.t = mark;
    const guide = useHelpGuide();
    expect(unmarkedTexts(guide)).toEqual([]);
    expect(guide.map((c) => c.id)).toEqual(HELP_CATEGORIES.map((c) => c.id));
    expect(guide.flatMap((c) => c.items.map((i) => i.href))).toEqual(HELP_CATEGORIES.flatMap((c) => c.items.map((i) => i.href)));
  });

  test("optional texts that a kind does not have stay absent instead of becoming translations of undefined", () => {
    i18n.t = mark;
    const kinds = useWritingKinds();
    expect(kinds.essay.branchCta).toBeUndefined();
    expect(kinds.essay.template).toBeUndefined();
    expect(kinds.book.branchCta).toBeDefined();
    expect("branchIntro" in kinds.lyrics && kinds.lyrics.branchIntro).toBeFalsy();
  });

  test("the structure of a config is unchanged: same kinds, same fields in the same order", () => {
    i18n.t = mark;
    const kinds = useWritingKinds();
    expect(Object.keys(kinds)).toEqual(Object.keys(KINDS));
    const entities = useEntityKinds();
    expect(Object.keys(entities)).toEqual(Object.keys(ENTITY_KINDS));
    for (const kind of Object.keys(ENTITY_KINDS) as (keyof typeof ENTITY_KINDS)[]) {
      const original = ENTITY_KINDS[kind].sections.flatMap((s) => s.fields.map((f) => `${f.type}:${f.key}`));
      const localized = entities[kind].sections.flatMap((s) => s.fields.map((f) => `${f.type}:${f.key}`));
      expect(localized).toEqual(original);
      expect(entities[kind].sections.map((s) => s.folded)).toEqual(ENTITY_KINDS[kind].sections.map((s) => s.folded));
    }
    // Link targets and the multiple flag survive localization.
    const links = entities.character.sections.flatMap((s) => s.fields).filter((f) => f.type === "link");
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect((link as { kinds: string[] }).kinds.length).toBeGreaterThan(0);
  });

  test("in Turkish the source text comes back untouched", () => {
    i18n.locale = "tr";
    i18n.t = (text) => translate("tr", text);
    expect(useWritingKinds().book).toEqual(KINDS.book);
    expect(useEntityKinds().place.label).toBe(ENTITY_KINDS.place.label);
  });

  test("in English no label of any kind is left in Turkish", () => {
    i18n.t = (text) => translate("en", text);
    const kinds = useWritingKinds();
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      if (kind === "journal") continue; // "Journal" is the same word in both
      expect(kinds[kind].label, kind).not.toBe(KINDS[kind].label);
      expect(kinds[kind].pitch, kind).not.toBe(KINDS[kind].pitch);
    }
    for (const [kind, cfg] of Object.entries(useEntityKinds())) {
      expect(cfg.label, kind).not.toBe(ENTITY_KINDS[kind as keyof typeof ENTITY_KINDS].label);
    }
  });

  test("useKindConfig picks the book's kind, and a book without kind is a book", () => {
    i18n.t = mark;
    expect(useKindConfig({ kind: "poetry" }).unit).toBe(mark(KINDS.poetry.unit));
    expect(useKindConfig({}).unit).toBe(mark(KINDS.book.unit));
    expect(useKindConfig(null).unit).toBe(mark(KINDS.book.unit));
    expect(useKindConfig(undefined).unit).toBe(mark(KINDS.book.unit));
  });
});

describe("todayTitle", () => {
  test("is the full date with the weekday, in the reader's language", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 26, 12, 0, 0)); // Thursday, local time
    const tr = todayTitle("tr");
    expect(tr).toContain("Perşembe");
    expect(tr).toContain("Kasım");
    expect(tr).toMatch(/26/u);
    expect(tr).toContain("2026");
    const en = todayTitle("en");
    expect(en).toContain("Thursday");
    expect(en).toContain("November");
    expect(en).toContain("2026");
  });

  test("changes with the day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1, 12));
    const a = todayTitle("en");
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    expect(todayTitle("en")).not.toBe(a);
  });
});
