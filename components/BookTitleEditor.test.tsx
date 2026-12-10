import { beforeEach, describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import BookTitleEditor from "@/components/BookTitleEditor";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

function book(extra: Partial<Doc<"books">> = {}) {
  return { _id: "b1", title: "Kış", visibility: "private", ownerId: "u1", ...extra } as Doc<"books">;
}

beforeEach(() => {
  fake.query(api.bookTags.forBook, []);
  fake.query(api.worlds.listForBook, []);
  fake.query(api.worlds.listMine, []);
});

const updates = () => fake.called(api.books.update).map((call) => call.args);

describe("BookTitleEditor flags", () => {
  test("turning +18 on sends only adult", async () => {
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    await user.click(screen.getByRole("button", { name: "+18" }));
    expect(updates()).toEqual([{ bookId: "b1", adult: true }]);
  });

  test("turning +18 off also clears smut, which cannot exist without it", async () => {
    const { user } = renderApp(<BookTitleEditor book={book({ adult: true, smut: true })} />);
    await user.click(screen.getByRole("button", { name: "+18" }));
    expect(updates()).toEqual([{ bookId: "b1", adult: false, smut: false }]);
  });

  test("smut sends only smut (the server implies +18) and toggles back off", async () => {
    const first = renderApp(<BookTitleEditor book={book()} />);
    await first.user.click(screen.getByRole("button", { name: "Smut" }));
    first.unmount();
    const second = renderApp(<BookTitleEditor book={book({ adult: true, smut: true })} />);
    await second.user.click(screen.getByRole("button", { name: "Smut" }));
    expect(updates()).toEqual([
      { bookId: "b1", smut: true },
      { bookId: "b1", smut: false },
    ]);
  });

  test("the pressed state follows the book's flags", () => {
    renderApp(<BookTitleEditor book={book({ adult: true })} />);
    expect(screen.getByRole("button", { name: "+18" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Smut" })).toHaveAttribute("aria-pressed", "false");
  });

  test("a failed update tells the writer instead of failing silently", async () => {
    fake.handle(api.books.update, () => {
      throw new Error("Bu işlem için yetkin yok.");
    });
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    await user.click(screen.getByRole("button", { name: "+18" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu işlem için yetkin yok.");
  });
});

describe("BookTitleEditor status", () => {
  test("an unfinished writing is not pressed; pressing it marks the writing complete and sends only the status", async () => {
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    const done = screen.getByRole("button", { name: "Tamamlandı" });
    expect(done).toHaveAttribute("aria-pressed", "false");
    await user.click(done);
    expect(updates()).toEqual([{ bookId: "b1", status: "complete" }]);
  });

  test("a complete writing is pressed, and pressing it again goes back to ongoing", async () => {
    const { user } = renderApp(<BookTitleEditor book={book({ status: "complete" })} />);
    const done = screen.getByRole("button", { name: "Tamamlandı" });
    expect(done).toHaveAttribute("aria-pressed", "true");
    await user.click(done);
    expect(updates()).toEqual([{ bookId: "b1", status: "ongoing" }]);
  });

  test("the flags and the status are independent", () => {
    renderApp(<BookTitleEditor book={book({ adult: true, status: "complete" })} />);
    expect(screen.getByRole("button", { name: "+18" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Smut" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Tamamlandı" })).toHaveAttribute("aria-pressed", "true");
  });

  test("a failed update tells the writer", async () => {
    fake.handle(api.books.update, () => {
      throw new Error("Bu kitabı düzenleyemezsin.");
    });
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    await user.click(screen.getByRole("button", { name: "Tamamlandı" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu kitabı düzenleyemezsin.");
  });
});

describe("BookTitleEditor text", () => {
  test("an emptied title falls back to the untitled name, and an unchanged title saves nothing", async () => {
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    const title = screen.getByDisplayValue("Kış");
    await user.click(title);
    await user.tab();
    expect(updates()).toEqual([]);
    await user.clear(title);
    await user.tab();
    expect(updates()).toHaveLength(1);
    expect(updates()[0].title).toBeTruthy();
    expect((title as HTMLInputElement).value).toBe(updates()[0].title);
  });

  test("a changed title is saved trimmed on blur", async () => {
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    const title = screen.getByDisplayValue("Kış");
    await user.clear(title);
    await user.type(title, "  Yaz  ");
    await user.tab();
    expect(updates()).toEqual([{ bookId: "b1", title: "Yaz" }]);
  });

  test("visibility toggles to the opposite of what the book has", async () => {
    const { user } = renderApp(<BookTitleEditor book={book({ visibility: "public" })} />);
    await user.click(screen.getByRole("button", { name: "Herkese açık" }));
    expect(updates()).toEqual([{ bookId: "b1", visibility: "private" }]);
  });
});

describe("tags", () => {
  test("adding appends to the existing tags; removing drops only that one", async () => {
    fake.query(api.bookTags.forBook, ["aşk", "savaş"]);
    const { user } = renderApp(<BookTitleEditor book={book()} />);
    await user.type(screen.getByRole("textbox", { name: "Etiket ekle" }), "gizem{Enter}");
    await user.click(screen.getAllByRole("button", { name: "Etiketi kaldır" })[0]);
    expect(fake.called(api.bookTags.set).map((c) => c.args)).toEqual([
      { bookId: "b1", tags: ["aşk", "savaş", "gizem"] },
      { bookId: "b1", tags: ["savaş"] },
    ]);
  });

  test("blank tags are ignored and the field disappears at the limit", async () => {
    fake.query(api.bookTags.forBook, []);
    const { user, unmount } = renderApp(<BookTitleEditor book={book()} />);
    await user.type(screen.getByRole("textbox", { name: "Etiket ekle" }), "   {Enter}");
    expect(fake.called(api.bookTags.set)).toEqual([]);
    unmount();
    fake.query(api.bookTags.forBook, Array.from({ length: 8 }, (_, i) => `t${i}`));
    renderApp(<BookTitleEditor book={book()} />);
    expect(screen.queryByRole("textbox", { name: "Etiket ekle" })).not.toBeInTheDocument();
  });
});
