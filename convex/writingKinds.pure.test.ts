import { describe, expect, test } from "vitest";
import { bookLanguageValidator, genreValidator, isOpenToBranches, kindOf, writingKindValidator } from "./writingKinds";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

describe("writing kinds tables", () => {
  test("validators accept exactly the declared values", () => {
    expect(literalsOf(writingKindValidator).sort()).toEqual(
      ["book", "column", "diary", "essay", "interview", "journal", "lyrics", "poetry", "project", "story"],
    );
    expect(literalsOf(genreValidator).sort()).toEqual(["fantasy", "historical", "horror", "mystery", "romance", "sciFi"]);
    expect(literalsOf(bookLanguageValidator).sort()).toEqual(["en", "tr"]);
  });

  test("a kindless legacy book is a book; a set kind wins", () => {
    expect(kindOf({})).toBe("book");
    expect(kindOf({ kind: undefined })).toBe("book");
    for (const kind of literalsOf(writingKindValidator) as Parameters<typeof kindOf>[0]["kind"][]) {
      expect(kindOf({ kind })).toBe(kind);
    }
  });

  test("only fiction and poetry are open to branches, legacy books included", () => {
    const open = literalsOf(writingKindValidator).filter((k) =>
      isOpenToBranches({ kind: k as "book" }),
    );
    expect(open.sort()).toEqual(["book", "poetry", "story"]);
    expect(isOpenToBranches({})).toBe(true);
  });
});
