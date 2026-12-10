import { beforeEach, describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import AddToList from "@/components/AddToList";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const bookId = "b1" as Id<"books">;
const winter = "l1" as Id<"readingLists">;
const secret = "l2" as Id<"readingLists">;

beforeEach(() => {
  fake.query(api.readingLists.listsContaining, [
    { _id: winter, title: "Kış listesi", visibility: "public", bookCount: 3, contains: true },
    { _id: secret, title: "Gizli liste", visibility: "private", bookCount: 0, contains: false },
  ]);
});

async function open() {
  const view = renderApp(<AddToList bookId={bookId} />);
  await view.user.click(screen.getByRole("button", { name: /Listeye ekle/ }));
  return view;
}

describe("AddToList", () => {
  test("stays closed until asked, shows which lists hold the book, and Escape closes it", async () => {
    const { user } = renderApp(<AddToList bookId={bookId} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Listeye ekle/ }));
    expect(screen.getByRole("checkbox", { name: /Kış listesi/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Gizli liste/ })).not.toBeChecked();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("ticking a list adds the book to it", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("checkbox", { name: /Gizli liste/ }));
    expect(fake.called(api.readingLists.addBook)).toEqual([{ name: "readingLists:addBook", args: { listId: secret, bookId } }]);
    expect(fake.called(api.readingLists.removeBook)).toEqual([]);
    expect(await screen.findByText("Listeye eklendi.")).toBeInTheDocument();
  });

  test("unticking a list takes the book out of it", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("checkbox", { name: /Kış listesi/ }));
    expect(fake.called(api.readingLists.removeBook)).toEqual([{ name: "readingLists:removeBook", args: { listId: winter, bookId } }]);
    expect(fake.called(api.readingLists.addBook)).toEqual([]);
    expect(await screen.findByText("Listeden çıkarıldı.")).toBeInTheDocument();
  });

  test("a refused change tells the reader why", async () => {
    fake.handle(api.readingLists.addBook, () => Promise.reject(new Error("Bu kitap listede zaten var.")));
    const { user } = await open();
    await user.click(screen.getByRole("checkbox", { name: /Gizli liste/ }));
    expect(await screen.findByText("Bu kitap listede zaten var.")).toBeInTheDocument();
  });

  test("a new list is created private and the book goes straight into it", async () => {
    fake.handle(api.readingLists.create, () => "l3");
    const { user } = await open();
    const submit = screen.getByRole("button", { name: "Liste oluştur" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Yeni liste" }), "  Yaz okumaları ");
    await user.click(submit);
    expect(fake.called(api.readingLists.create)).toEqual([
      { name: "readingLists:create", args: { title: "  Yaz okumaları ", visibility: "private" } },
    ]);
    expect(fake.called(api.readingLists.addBook)).toEqual([{ name: "readingLists:addBook", args: { listId: "l3", bookId } }]);
    expect(screen.getByRole("textbox", { name: "Yeni liste" })).toHaveValue("");
  });

  test("with no lists yet it says so", async () => {
    fake.query(api.readingLists.listsContaining, []);
    await open();
    expect(screen.getByText("Henüz listen yok. Aşağıdan ilkini oluştur.")).toBeInTheDocument();
  });
});
