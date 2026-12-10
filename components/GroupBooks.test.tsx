import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import GroupBooks from "@/components/GroupBooks";
import type { Group } from "@/components/GroupMembers";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const shared = (bookId: string, title: string, over: Record<string, unknown> = {}) => ({
  bookId,
  title,
  kind: "book",
  sharedBy: "u2",
  sharedByName: "ada",
  note: null,
  sharedAt: Date.now() - 3600_000,
  mine: false,
  openSuggestions: null,
  ...over,
});

function group(over: Record<string, unknown> = {}) {
  return {
    _id: "g1",
    name: "Cumartesi",
    description: null,
    isOwner: false,
    createdAt: 0,
    members: [],
    books: [],
    acceptedCount: 2,
    maxMembers: 12,
    ...over,
  } as unknown as Group;
}

const desk = (...books: [string, string][]) =>
  fake.query(
    api.books.myDesk,
    books.map(([_id, title]) => ({ _id, title, kind: "book" })),
  );

describe("GroupBooks", () => {
  test("lists each writing with its sharer, note and a link; suggestions show only on the viewer's own", () => {
    renderApp(
      <GroupBooks
        group={group({
          books: [shared("b1", "Kuzey", { note: "yazım hatalarına bak" }), shared("b2", "Güney", { mine: true, sharedBy: "u1", sharedByName: "ben", openSuggestions: 3 })],
        })}
      />,
    );
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first).getByRole("link", { name: "Kuzey" })).toHaveAttribute("href", "/book/b1");
    expect(first).toHaveTextContent("@ada");
    expect(first).toHaveTextContent("yazım hatalarına bak");
    expect(first).not.toHaveTextContent("açık öneri");
    expect(within(second).getByRole("link", { name: "3 açık öneri" })).toHaveAttribute("href", "/book/b2");
  });

  test("a +18 writing stays shared and carries its marks; a plain one carries none", () => {
    renderApp(<GroupBooks group={group({ books: [shared("b1", "Kuzey", { adult: true, smut: true }), shared("b2", "Güney", { adult: false, smut: false })] })} />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(within(first).getByText("+18")).toBeInTheDocument();
    expect(within(first).getByText("Smut")).toBeInTheDocument();
    expect(within(second).queryByText("+18")).not.toBeInTheDocument();
  });

  test("a member can unshare their own writing only; the group owner can unshare any", async () => {
    const books = [shared("b1", "Kuzey"), shared("b2", "Güney", { mine: true })];
    const first = renderApp(<GroupBooks group={group({ books })} />);
    const items = screen.getAllByRole("listitem");
    expect(within(items[0]).queryByRole("button")).toBeNull();
    await first.user.click(within(items[1]).getByRole("button", { name: "Paylaşımı kaldır" }));
    expect(fake.called(api.groups.unshare).map((c) => c.args)).toEqual([{ groupId: "g1", bookId: "b2" }]);
    first.unmount();

    renderApp(<GroupBooks group={group({ isOwner: true, books })} />);
    expect(screen.getAllByRole("button", { name: "Paylaşımı kaldır" })).toHaveLength(2);
  });

  test("sharing is disabled until a second person has joined", () => {
    renderApp(<GroupBooks group={group({ acceptedCount: 1 })} />);
    expect(screen.getByRole("button", { name: "Bir yazı paylaş" })).toBeDisabled();
    expect(screen.getByText("Önce gruba en az bir kişi katılsın.")).toBeInTheDocument();
  });

  test("the picker offers only writings not shared yet and shares the chosen one with the note", async () => {
    desk(["b1", "Kuzey"], ["b2", "Güney"], ["b3", "Doğu"]);
    const { user } = renderApp(<GroupBooks group={group({ books: [shared("b1", "Kuzey", { mine: true })] })} />);
    await user.click(screen.getByRole("button", { name: "Bir yazı paylaş" }));
    const dialog = screen.getByRole("dialog");
    const choices = within(dialog).getAllByRole("listitem");
    expect(choices).toHaveLength(2);
    expect(within(dialog).queryByText("Kuzey")).toBeNull();
    await user.type(within(dialog).getByRole("textbox"), "bak lütfen");
    await user.click(within(choices[1]).getByRole("button", { name: "Paylaş" }));
    expect(fake.called(api.groups.share).map((c) => c.args)).toEqual([{ groupId: "g1", bookId: "b3", note: "bak lütfen" }]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("when every writing is shared already the picker says so", async () => {
    desk(["b1", "Kuzey"]);
    const { user } = renderApp(<GroupBooks group={group({ books: [shared("b1", "Kuzey", { mine: true })] })} />);
    await user.click(screen.getByRole("button", { name: "Bir yazı paylaş" }));
    expect(within(screen.getByRole("dialog")).getByText(/Paylaşacak başka yazın yok/)).toBeInTheDocument();
  });

  test("a refused share keeps the picker open and tells the writer", async () => {
    desk(["b1", "Kuzey"]);
    fake.handle(api.groups.share, () => {
      throw new Error("Bir grupta en fazla 60 yazı paylaşılabilir.");
    });
    const { user } = renderApp(<GroupBooks group={group()} />);
    await user.click(screen.getByRole("button", { name: "Bir yazı paylaş" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Paylaş" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("en fazla 60 yazı");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
