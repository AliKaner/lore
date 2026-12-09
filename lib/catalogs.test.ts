import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { bookmarkStyleValidator, BOOKMARK_STYLES, DEFAULT_BOOKMARK_STYLE } from "@/convex/bookmarkStyles";
import { markColorValidator, MARK_COLORS, LEGACY_QUOTE_COLOR } from "@/convex/markColors";
import { USER_TITLES, userTitleValidator } from "@/convex/userTitleKinds";
import { genreValidator, writingKindValidator, bookLanguageValidator, isOpenToBranches, kindOf, type WritingKind } from "@/convex/writingKinds";
import { WORK_LOG_KINDS, workLogKindValidator } from "@/convex/workLogKinds";
import { ROOM_EMOJI, ROOM_MESSAGE_MAX, isRoomEmoji, messageLength } from "@/convex/roomChat";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, isImageType } from "@/convex/imageTypes";
import { GENRE_LABELS, GENRE_ORDER } from "@/lib/genres";
import { KINDS, KIND_ORDER, kindConfig } from "@/lib/writingKinds";
import { HELP_CATEGORIES } from "@/lib/helpGuide";
import { USER_TITLE_INFO } from "@/lib/userTitles";
import { BOOKMARK_LOOK } from "@/lib/bookmarkStyle";
import { MARK_LOOK } from "@/lib/markColors";

// The literal values a Convex union validator accepts.
const valuesOf = (validator: { members: unknown[] }) => validator.members.map((m) => (m as { value: string }).value);
const sorted = (xs: readonly string[]) => [...xs].sort();

describe("catalogs agree with the server validators", () => {
  test("writing kinds: order, configs and validator list the same kinds, once each", () => {
    const server = valuesOf(writingKindValidator);
    expect(sorted(KIND_ORDER)).toEqual(sorted(server));
    expect(new Set(KIND_ORDER).size).toBe(KIND_ORDER.length);
    expect(sorted(Object.keys(KINDS))).toEqual(sorted(server));
  });

  test("genres: ordered labels cover exactly the validator's genres", () => {
    const server = valuesOf(genreValidator);
    expect(sorted(GENRE_ORDER)).toEqual(sorted(server));
    expect(new Set(GENRE_ORDER).size).toBe(GENRE_ORDER.length);
    expect(sorted(Object.keys(GENRE_LABELS))).toEqual(sorted(server));
  });

  test("book languages are Turkish and English", () => {
    expect(sorted(valuesOf(bookLanguageValidator))).toEqual(["en", "tr"]);
  });

  test("mark colors: list, looks and validator match; the legacy colour is one of them", () => {
    const server = valuesOf(markColorValidator);
    expect(sorted(MARK_COLORS)).toEqual(sorted(server));
    expect(sorted(Object.keys(MARK_LOOK))).toEqual(sorted(server));
    expect(MARK_COLORS).toContain(LEGACY_QUOTE_COLOR);
    for (const look of Object.values(MARK_LOOK)) {
      expect(look.label.trim()).not.toBe("");
      expect(look.color).toMatch(/^(#[0-9a-f]{6}|var\(--[\w-]+\))$/iu);
    }
  });

  test("bookmark styles: list, looks and validator match, and the default is one of them", () => {
    const server = valuesOf(bookmarkStyleValidator);
    expect(sorted(BOOKMARK_STYLES)).toEqual(sorted(server));
    expect(sorted(Object.keys(BOOKMARK_LOOK))).toEqual(sorted(server));
    expect(BOOKMARK_STYLES[0]).toBe(DEFAULT_BOOKMARK_STYLE);
    expect(new Set(Object.values(BOOKMARK_LOOK).map((l) => l.color)).size).toBe(server.length);
  });

  test("user titles: the labelled titles are exactly the ones the server stores", () => {
    const server = valuesOf(userTitleValidator);
    expect(sorted(USER_TITLES)).toEqual(sorted(server));
    expect(sorted(Object.keys(USER_TITLE_INFO))).toEqual(sorted(server));
    for (const info of Object.values(USER_TITLE_INFO)) {
      expect(info.label.trim()).not.toBe("");
      expect(info.hint.trim()).not.toBe("");
    }
    expect(new Set(Object.values(USER_TITLE_INFO).map((i) => i.label)).size).toBe(server.length);
  });

  test("work log kinds: the list covers the validator exactly, once each", () => {
    expect(sorted(WORK_LOG_KINDS)).toEqual(sorted(valuesOf(workLogKindValidator)));
    expect(new Set(WORK_LOG_KINDS).size).toBe(WORK_LOG_KINDS.length);
  });
});

describe("writing kind configs", () => {
  test("every kind has the texts the writing screen needs", () => {
    for (const kind of KIND_ORDER) {
      const cfg = KINDS[kind];
      for (const field of ["label", "untitled", "pitch", "unit", "unitTitlePlaceholder", "firstUnitCta", "continueCta", "mapLabel"] as const) {
        expect(cfg[field].trim(), `${kind}.${field}`).not.toBe("");
      }
      expect(cfg.traits.length, kind).toBeGreaterThan(0);
    }
  });

  test("kinds open to branches carry the branch texts; closed ones do not", () => {
    for (const kind of KIND_ORDER) {
      const open = isOpenToBranches({ kind });
      expect(Boolean(KINDS[kind].branchCta), kind).toBe(open);
      expect(Boolean(KINDS[kind].branchIntro), kind).toBe(open);
    }
  });

  test("templates are valid paragraph HTML an editor can load", () => {
    for (const kind of KIND_ORDER) {
      const template = KINDS[kind].template;
      if (!template) continue;
      expect(template, kind).toMatch(/^(<(p|h2)>.*?<\/(p|h2)>)+$/u);
      // Tags balance.
      expect((template.match(/<(p|h2|strong)>/gu) ?? []).length).toBe((template.match(/<\/(p|h2|strong)>/gu) ?? []).length);
    }
  });

  test("only the dated kinds title their pages by date, and they are the personal ones", () => {
    const dated = KIND_ORDER.filter((kind) => KINDS[kind].datedTitle);
    expect(dated).toEqual(["journal", "diary"]);
  });

  test("kindConfig: a book with no kind is a book", () => {
    expect(kindConfig({})).toBe(KINDS.book);
    expect(kindConfig({ kind: "lyrics" })).toBe(KINDS.lyrics);
    expect(kindOf({})).toBe("book");
  });

  test("labels are distinct, so the kind picker has no twin cards", () => {
    expect(new Set(KIND_ORDER.map((k) => KINDS[k].label)).size).toBe(KIND_ORDER.length);
  });
});

describe("branching rules", () => {
  const open: WritingKind[] = ["book", "story", "poetry"];
  test("fiction and poetry are open to readers' branches; everything else stays single-author", () => {
    for (const kind of KIND_ORDER) expect(isOpenToBranches({ kind }), kind).toBe(open.includes(kind));
    expect(isOpenToBranches({})).toBe(true);
  });
});

describe("image uploads", () => {
  test("only raster formats; SVG and HTML are refused because they can carry script", () => {
    for (const type of IMAGE_TYPES) expect(isImageType(type)).toBe(true);
    for (const type of ["image/svg+xml", "text/html", "application/pdf", "image/PNG", "image/png; charset=x", "", "png", "image/*"]) {
      expect(isImageType(type), type).toBe(false);
    }
  });

  test("the size limit is 10 MiB", () => {
    expect(MAX_IMAGE_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("help guide", () => {
  test("category and item ids are unique", () => {
    const categories = HELP_CATEGORIES.map((c) => c.id);
    expect(new Set(categories).size).toBe(categories.length);
    const items = HELP_CATEGORIES.flatMap((c) => c.items.map((i) => i.id));
    expect(new Set(items).size).toBe(items.length);
  });

  test("every item says what and how, and no category is empty", () => {
    for (const category of HELP_CATEGORIES) {
      expect(category.items.length, category.id).toBeGreaterThan(0);
      for (const item of category.items) {
        expect(item.title.trim(), item.id).not.toBe("");
        expect(item.how.trim().length, item.id).toBeGreaterThan(20);
      }
    }
  });

  test("every link points at a page that exists in the app", () => {
    const root = path.resolve(__dirname, "../app");
    const hrefs = HELP_CATEGORIES.flatMap((c) => c.items.flatMap((i) => (i.href ? [i.href] : [])));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(href, href).toMatch(/^\/[a-z0-9\-/]*$/u);
      const file = path.join(root, href, "page.tsx");
      expect(existsSync(file), href).toBe(true);
    }
  });
});

describe("room chat limits", () => {
  test("an emoji counts as one character for the 300 limit, not two UTF-16 units", () => {
    expect(ROOM_MESSAGE_MAX).toBe(300);
    expect(messageLength("")).toBe(0);
    expect(messageLength("abc")).toBe(3);
    expect(messageLength("😂")).toBe(1);
    expect(messageLength("👍🏽")).toBe(2); // base + skin tone modifier
    expect(messageLength("ğüşiİı")).toBe(6);
    expect(messageLength("😂".repeat(ROOM_MESSAGE_MAX))).toBe(ROOM_MESSAGE_MAX);
    expect("😂".repeat(ROOM_MESSAGE_MAX).length).toBeGreaterThan(ROOM_MESSAGE_MAX);
  });

  test("the quick-bar reactions are one-tap emoji and each is recognised as one", () => {
    expect(new Set(ROOM_EMOJI).size).toBe(ROOM_EMOJI.length);
    for (const emoji of ROOM_EMOJI) {
      expect(isRoomEmoji(emoji)).toBe(true);
      expect(messageLength(emoji)).toBeLessThanOrEqual(2); // e.g. ❤️ is a heart + variation selector
    }
  });

  test("free text is not a reaction: only the exact quick-bar emoji are", () => {
    for (const body of ["", " 👍", "👍 ", "👍👍", "hello", "🦄", "❤", "toString"]) expect(isRoomEmoji(body), JSON.stringify(body)).toBe(false);
  });
});
