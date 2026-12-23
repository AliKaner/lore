import { beforeEach, describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import FollowingPage from "./page";

const item = (id: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  title: `Bölüm ${id}`,
  words: 400,
  at: 0,
  authorId: "u2",
  authorName: "ada",
  bookId: `b-${id}`,
  bookTitle: `Kitap ${id}`,
  bookAdult: false,
  bookSmut: false,
  coverStorageId: null,
  isBranch: false,
  ...over,
});

beforeEach(() => {
  fake.query(api.follows.myFollowing, []);
  fake.query(api.follows.writingBoard, null);
  fake.query(api.files.getUrl, null);
});

describe("the following feed and +18 writings", () => {
  test("a new chapter of a +18 writing stays in the feed with its marks; the cover is blurred until revealed", async () => {
    fake.query(api.follows.feed, { following: 1, items: [item("1", { bookAdult: true, bookSmut: true }), item("2")] });
    const { user } = renderApp(<FollowingPage />);
    const row = screen.getByRole("link", { name: "Bölüm 1" }).closest("li")!;
    expect(within(row).getByText("+18")).toBeInTheDocument();
    expect(within(row).getByText("Smut")).toBeInTheDocument();
    expect(within(row).getByRole("link", { name: "Bölüm 1" })).toBeVisible();
    expect(row.querySelectorAll("[inert]")).toHaveLength(1);
    const plain = screen.getByRole("link", { name: "Bölüm 2" }).closest("li")!;
    expect(plain.querySelectorAll("[inert]")).toHaveLength(0);

    await user.click(within(row).getByRole("button", { name: "+18 · içerik gizli" }));
    await user.click(screen.getByRole("button", { name: /18 yaşındayım/ }));
    expect(row.querySelectorAll("[inert]")).toHaveLength(0);
  });
});
