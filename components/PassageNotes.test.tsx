import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { NotesList } from "@/components/PassageNotes";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const note = (id: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  quote: "yanlız",
  before: "",
  body: "",
  resolved: false,
  createdAt: Date.now() - 1000,
  name: "ada",
  mine: false,
  ...over,
});

function show(notes: unknown[], canEdit: boolean) {
  fake.query(api.beta.forChapter, { writer: true, canEdit, notes });
  return renderApp(<NotesList container={{ current: null }} chapterId={"c1" as Id<"chapters">} />);
}

describe("NotesList spelling suggestions", () => {
  test("an ordinary note keeps its words and body", () => {
    show([note("n1", { quote: "güzel cümle", body: "Çok iyi" })], true);
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent("Çok iyi");
    expect(item.querySelector("del")).toBeNull();
    expect(within(item).queryByRole("button", { name: "Kabul et" })).toBeNull();
  });

  test("a suggestion shows words → spelling with Accept for the chapter's author, and keeps Çözüldü", async () => {
    const { user } = show([note("n1", { suggestion: "yalnız", body: "TDK" })], true);
    const item = screen.getByRole("listitem");
    expect(item.querySelector("del")).toHaveTextContent("yanlız");
    expect(item.querySelector("ins")).toHaveTextContent("yalnız");
    expect(item).toHaveTextContent("TDK");
    await user.click(within(item).getByRole("button", { name: "Kabul et" }));
    await user.click(within(item).getByRole("button", { name: "Reddet" }));
    await user.click(within(item).getByRole("button", { name: "Çözüldü" }));
    expect(fake.called(api.typos.accept).map((c) => c.args)).toEqual([{ noteId: "n1" }]);
    expect(fake.called(api.typos.decline).map((c) => c.args)).toEqual([{ noteId: "n1" }]);
    expect(fake.called(api.beta.resolveNote).map((c) => c.args)).toEqual([{ noteId: "n1", resolved: true }]);
  });

  test("a co-author cannot accept, only decline", () => {
    show([note("n1", { suggestion: "yalnız" })], false);
    expect(screen.queryByRole("button", { name: "Kabul et" })).toBeNull();
    expect(screen.getByText("Bu bölümün metnini yazarı değiştirebilir.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reddet" })).toBeInTheDocument();
  });

  test("answered suggestions carry their outcome and no answer buttons", async () => {
    const { user } = show(
      [note("n1", { suggestion: "yalnız", resolved: true, outcome: "accepted" }), note("n2", { suggestion: "herkes", quote: "herkez", resolved: true, outcome: "declined" })],
      true,
    );
    await user.click(screen.getByRole("button", { name: "2 çözüldü" }));
    const [accepted, declined] = screen.getAllByRole("listitem");
    expect(accepted).toHaveTextContent("Kabul edildi");
    expect(declined).toHaveTextContent("Reddedildi");
    expect(screen.queryByRole("button", { name: "Kabul et" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reddet" })).toBeNull();
  });
});
