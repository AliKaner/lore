import { beforeEach, describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import WritingBoard from "./WritingBoard";

const person = (id: string, name: string, over: Record<string, number> = {}) => ({
  _id: id, name, avatarStorageId: null, today: 0, yesterday: 0, week: 0, ...over,
});
const board = (over: Record<string, unknown> = {}) => ({
  following: 2,
  sharing: true,
  me: { _id: "me", avatarStorageId: null, today: 0, yesterday: 400, week: 900 },
  people: [person("u1", "mert", { yesterday: 1000, today: 250, week: 3200 }), person("u2", "ada", { yesterday: 100, week: 500 })],
  ...over,
});

beforeEach(() => {
  fake.query(api.files.getUrl, null);
});

describe("WritingBoard", () => {
  test("lists me and the writers I follow, most this week first, with the headline sentence", () => {
    fake.query(api.follows.writingBoard, board());
    renderApp(<WritingBoard />);
    const names = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(names[0]).toContain("@mert");
    expect(names[1]).toContain("Sen");
    expect(names[2]).toContain("@ada");
    expect(screen.getByText(/@mert dün 1\.000 kelime yazdı, sen 400\./)).toBeInTheDocument();
    expect(within(screen.getAllByRole("listitem")[0]).getByText("3.200")).toBeInTheDocument();
  });

  test("says so when I wrote nothing yesterday", () => {
    fake.query(api.follows.writingBoard, board({ me: { _id: "me", avatarStorageId: null, today: 0, yesterday: 0, week: 0 } }));
    renderApp(<WritingBoard />);
    expect(screen.getByText(/@mert dün 1\.000 kelime yazdı; sen yazmadın\./)).toBeInTheDocument();
  });

  test("I am left off the list while my own sharing is off, and the box shows it", () => {
    fake.query(api.follows.writingBoard, board({ sharing: false }));
    renderApp(<WritingBoard />);
    expect(screen.queryByText("Sen")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  test("the box turns sharing on or off", async () => {
    fake.query(api.follows.writingBoard, board());
    const { user } = renderApp(<WritingBoard />);
    await user.click(screen.getByRole("checkbox"));
    expect(fake.called(api.goals.setShareWriting)).toMatchObject([{ args: { share: false } }]);
  });

  test("nothing at all until I follow someone", () => {
    fake.query(api.follows.writingBoard, board({ following: 0, people: [] }));
    renderApp(<WritingBoard />);
    expect(screen.queryByText("Yazma panosu")).not.toBeInTheDocument();
  });

  test("when no one shares, it says that instead of an empty table", () => {
    fake.query(api.follows.writingBoard, board({ people: [] }));
    renderApp(<WritingBoard />);
    expect(screen.getByText("Takip ettiklerinden henüz kimse kelime sayısını paylaşmıyor.")).toBeInTheDocument();
  });
});
