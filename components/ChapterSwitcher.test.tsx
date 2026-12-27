import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import ChapterSwitcher, { writingOrder } from "@/components/ChapterSwitcher";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { api } from "@/convex/_generated/api";
import type { ChapterSummary } from "@/convex/chapters";
import type { Id } from "@/convex/_generated/dataModel";

const chapter = (id: string, parent: string | undefined, order = 0, isCanonical = true) =>
  ({ _id: id, parentChapterId: parent, order, isCanonical, title: `Chapter ${id}`, authorId: "me" }) as unknown as ChapterSummary;

const book = "b" as Id<"books">;
const me = "me" as Id<"users">;

function setup(chapterId: string) {
  fake.query(api.chapters.getTree, [chapter("c", "b"), chapter("side", "a", 1, false), chapter("a", undefined), chapter("b", "a")]);
  const onGo = vi.fn();
  const view = renderApp(<ChapterSwitcher bookId={book} authorId={me} chapterId={chapterId as Id<"chapters">} onGo={onGo} />);
  return { ...view, onGo };
}

describe("ChapterSwitcher", () => {
  test("goes through the main line first, then the branches", () => {
    const rows = writingOrder([chapter("side", "a", 1, false), chapter("b", "a"), chapter("a", undefined), chapter("c", "b")]);
    expect(rows.map((row) => row.chapter._id)).toEqual(["a", "b", "c", "side"]);
  });

  test("moves to the chapter before and after, by button and by key", () => {
    const { onGo } = setup("b");
    fireEvent.click(screen.getByRole("button", { name: "Sonraki bölüm" }));
    expect(onGo).toHaveBeenLastCalledWith("/book/b/chapter/c/edit");
    fireEvent.keyDown(window, { key: "PageUp", altKey: true });
    expect(onGo).toHaveBeenLastCalledWith("/book/b/chapter/a/edit");
  });

  test("offers a new chapter from the last one", () => {
    const { onGo } = setup("side");
    fireEvent.click(screen.getByRole("button", { name: "Bölümler" }));
    fireEvent.click(screen.getByRole("button", { name: "Yeni bölüm" }));
    expect(onGo).toHaveBeenLastCalledWith("/book/b/chapter/side/write");
  });
});
