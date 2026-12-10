import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import TypoInbox from "@/components/TypoInbox";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import type { Id } from "@/convex/_generated/dataModel";

const suggestion = (id: string, chapterId: string, chapterTitle: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  chapterId,
  chapterTitle,
  quote: "yanlız",
  suggestion: "yalnız",
  comment: null,
  readerName: "ada",
  createdAt: Date.now() - 3 * 60 * 60 * 1000,
  canApply: true,
  ...over,
});

const bookId = "b1" as Id<"books">;
const open = async (ui = <TypoInbox bookId={bookId} className="tool" />) => {
  const view = renderApp(ui);
  await view.user.click(screen.getByRole("button", { name: /Yazım önerileri/ }));
  return view;
};

describe("TypoInbox", () => {
  test("is hidden while loading, for non-writers and with nothing waiting", () => {
    fake.query(api.typos.forBook, undefined);
    const view = renderApp(<TypoInbox bookId={bookId} className="tool" />);
    expect(screen.queryByRole("button")).toBeNull();
    fake.query(api.typos.forBook, null);
    expect(screen.queryByRole("button")).toBeNull();
    fake.query(api.typos.forBook, []);
    expect(screen.queryByRole("button")).toBeNull();
    view.unmount();
  });

  test("the button counts what waits", () => {
    fake.query(api.typos.forBook, [suggestion("n1", "c1", "Bir"), suggestion("n2", "c2", "İki")]);
    renderApp(<TypoInbox bookId={bookId} className="tool" />);
    expect(screen.getByRole("button", { name: "Yazım önerileri 2" })).toBeInTheDocument();
  });

  test("lists suggestions by chapter, each chapter linking to itself, each row with words, note, reader and time", async () => {
    fake.query(api.typos.forBook, [
      suggestion("n1", "c1", "Bir", { comment: "Bitişik yazılmaz" }),
      suggestion("n2", "c2", "İki", { quote: "herkez", suggestion: "herkes", readerName: null }),
      suggestion("n3", "c1", "Bir", { quote: "birşey", suggestion: "bir şey" }),
    ]);
    await open();
    const dialog = screen.getByRole("dialog", { name: "Yazım önerileri" });
    expect(within(dialog).getByRole("link", { name: "Bir" })).toHaveAttribute("href", "/book/b1/chapter/c1");
    expect(within(dialog).getByRole("link", { name: "İki" })).toHaveAttribute("href", "/book/b1/chapter/c2");
    expect(within(dialog).getAllByRole("link")).toHaveLength(2);
    const rows = within(dialog).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector("del")).toHaveTextContent("yanlız");
    expect(rows[0].querySelector("ins")).toHaveTextContent("yalnız");
    expect(rows[0]).toHaveTextContent("Bitişik yazılmaz");
    expect(rows[0]).toHaveTextContent("@ada");
    expect(rows[0]).toHaveTextContent("3 saat önce");
    expect(rows[1]).toHaveTextContent("birşey");
    expect(rows[2]).toHaveTextContent("Silinmiş hesap");
  });

  test("Accept is offered only to the chapter's author; others are told who can", async () => {
    fake.query(api.typos.forBook, [suggestion("n1", "c1", "Bir"), suggestion("n2", "c2", "İki", { canApply: false })]);
    await open();
    const [mine, theirs] = screen.getAllByRole("listitem");
    expect(within(mine).getByRole("button", { name: "Kabul et" })).toBeInTheDocument();
    expect(within(theirs).queryByRole("button", { name: "Kabul et" })).toBeNull();
    expect(theirs).toHaveTextContent("Bu bölümün metnini yazarı değiştirebilir.");
    expect(within(theirs).getByRole("button", { name: "Reddet" })).toBeInTheDocument();
  });

  test("Accept, Decline and Gördüm each answer for their own suggestion", async () => {
    fake.query(api.typos.forBook, [suggestion("n1", "c1", "Bir"), suggestion("n2", "c1", "Bir")]);
    const { user } = await open();
    const [first, second] = screen.getAllByRole("listitem");
    await user.click(within(first).getByRole("button", { name: "Kabul et" }));
    await user.click(within(second).getByRole("button", { name: "Reddet" }));
    await user.click(within(second).getByRole("button", { name: "Gördüm" }));
    expect(fake.called(api.typos.accept).map((c) => c.args)).toEqual([{ noteId: "n1" }]);
    expect(fake.called(api.typos.decline).map((c) => c.args)).toEqual([{ noteId: "n2" }]);
    expect(fake.called(api.beta.resolveNote).map((c) => c.args)).toEqual([{ noteId: "n2", resolved: true }]);
  });

  test("when the server refuses, the writer is told and the row stays", async () => {
    fake.query(api.typos.forBook, [suggestion("n1", "c1", "Bir")]);
    fake.handle(api.typos.accept, () => {
      throw new Error("Bu öneri metinde birden fazla yerde geçiyor; elle düzelt.");
    });
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Kabul et" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu öneri metinde birden fazla yerde geçiyor; elle düzelt.");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  test("Escape and the close button shut the list", async () => {
    fake.query(api.typos.forBook, [suggestion("n1", "c1", "Bir")]);
    const { user } = await open();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: /Yazım önerileri/ }));
    await user.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
