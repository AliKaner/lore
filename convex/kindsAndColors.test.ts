import { describe, expect, test } from "vitest";
import { USER_TITLES, userTitleValidator } from "./userTitleKinds";
import { WORK_LOG_KINDS, workLogKindValidator } from "./workLogKinds";
import { notificationKind } from "./notificationKinds";
import { BOOKMARK_STYLES, DEFAULT_BOOKMARK_STYLE, bookmarkStyleValidator } from "./bookmarkStyles";
import { LEGACY_QUOTE_COLOR, MARK_COLORS, markColorValidator } from "./markColors";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

const unique = (xs: readonly string[]) => new Set(xs).size === xs.length;

describe("constant lists match their validators", () => {
  test.each([
    ["userTitles", USER_TITLES as readonly string[], userTitleValidator],
    ["workLogKinds", WORK_LOG_KINDS as string[], workLogKindValidator],
    ["bookmarkStyles", BOOKMARK_STYLES as string[], bookmarkStyleValidator],
    ["markColors", MARK_COLORS as string[], markColorValidator],
  ])("%s: same members, no duplicates", (_name, list, validator) => {
    const declared = literalsOf(validator);
    expect(unique(declared)).toBe(true);
    expect(unique(list)).toBe(true);
    expect([...list].sort()).toEqual([...declared].sort());
  });

  test("notification kinds are unique and include every kind the app emits", () => {
    const declared = literalsOf(notificationKind);
    expect(unique(declared)).toBe(true);
    expect(declared).toEqual(
      expect.arrayContaining(["branch", "comment", "proposal", "proposalMerged", "proposalClosed", "member", "follow", "newChapter", "note", "betaJoined", "support", "branchHidden"]),
    );
  });
});

describe("defaults", () => {
  test("the default bookmark is the first style and a valid one", () => {
    expect(DEFAULT_BOOKMARK_STYLE).toBe(BOOKMARK_STYLES[0]);
    expect(literalsOf(bookmarkStyleValidator)).toContain(DEFAULT_BOOKMARK_STYLE);
  });

  test("legacy underlines map to a colour a reader can still pick", () => {
    expect(MARK_COLORS).toContain(LEGACY_QUOTE_COLOR);
  });
});
