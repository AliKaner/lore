import { describe, expect, test } from "vitest";
import { renderHook } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { fake } from "@/components/testing/convex";
import { useCommunityOpen } from "@/lib/community";
import { useBookNames } from "@/lib/bookNames";
import { ENTITY_KINDS } from "@/convex/entityKinds";

describe("useCommunityOpen", () => {
  test("is whatever the server says once it answers", () => {
    fake.query(api.books.communityStatus, { open: true });
    expect(renderHook(() => useCommunityOpen()).result.current).toBe(true);
    fake.query(api.books.communityStatus, { open: false });
    expect(renderHook(() => useCommunityOpen()).result.current).toBe(false);
  });

  test("closed while loading or when there is no answer", () => {
    fake.query(api.books.communityStatus, undefined);
    expect(renderHook(() => useCommunityOpen()).result.current).toBe(false);
  });
});

describe("useBookNames", () => {
  const bookId = "book1" as Id<"books">;
  const entity = (over: Record<string, unknown>) => ({ _id: "e1", name: "Selin", kind: "character", ...over });

  test("while loading there are no names", () => {
    fake.query(api.entities.listForBook, undefined);
    expect(renderHook(() => useBookNames(bookId)).result.current).toEqual([]);
  });

  test("each entity becomes a name entry whose detail is its kind and summary", () => {
    fake.query(api.entities.listForBook, [
      entity({ _id: "e1", name: "Selin", kind: "character", summary: "Gemi kaptanı" }),
      entity({ _id: "e2", name: "Liman", kind: "place" }),
    ]);
    const names = renderHook(() => useBookNames(bookId)).result.current;
    expect(names).toEqual([
      { id: "e1", name: "Selin", kind: "character", detail: `${ENTITY_KINDS.character.label} · Gemi kaptanı` },
      { id: "e2", name: "Liman", kind: "place", detail: ENTITY_KINDS.place.label },
    ]);
  });

  test("an empty summary counts as none, so no dangling separator", () => {
    fake.query(api.entities.listForBook, [entity({ summary: "" })]);
    expect(renderHook(() => useBookNames(bookId)).result.current[0].detail).toBe(ENTITY_KINDS.character.label);
  });

  test("asks for the names of the given book", () => {
    let asked: unknown;
    fake.query(api.entities.listForBook, (args: unknown) => ((asked = args), []));
    renderHook(() => useBookNames(bookId));
    expect(asked).toEqual({ bookId });
  });
});
