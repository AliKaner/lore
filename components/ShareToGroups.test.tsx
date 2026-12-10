import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import ShareToGroups from "@/components/ShareToGroups";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const row = (groupId: string, name: string, shared: boolean) => ({ groupId, name, shared, note: null });
const open = async (user: ReturnType<typeof renderApp>["user"]) => {
  await user.click(screen.getByRole("button", { name: "Okuma gruplarıyla paylaş" }));
  return screen.getByRole("dialog");
};

describe("ShareToGroups", () => {
  test("is hidden for anyone but the writing's owner", () => {
    fake.query(api.groups.forBook, null);
    renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("lists the groups with the action each one offers", async () => {
    fake.query(api.groups.forBook, [row("g1", "Cumartesi", false), row("g2", "Pazar", true)]);
    const { user } = renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    const dialog = await open(user);
    const [first, second] = within(dialog).getAllByRole("listitem");
    expect(first).toHaveTextContent("Cumartesi");
    expect(within(first).getByRole("button", { name: "Paylaş" })).toBeInTheDocument();
    expect(second).toHaveTextContent("Pazar");
    expect(within(second).getByRole("button", { name: "Paylaşımı kaldır" })).toBeInTheDocument();
  });

  test("sharing sends the group, the writing and the trimmed note; unsharing sends no note", async () => {
    fake.query(api.groups.forBook, [row("g1", "Cumartesi", false), row("g2", "Pazar", true)]);
    const { user } = renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    const dialog = await open(user);
    await user.type(within(dialog).getByRole("textbox"), "  yazım hatalarına bak ");
    const [first, second] = within(dialog).getAllByRole("listitem");
    await user.click(within(first).getByRole("button", { name: "Paylaş" }));
    await user.click(within(second).getByRole("button", { name: "Paylaşımı kaldır" }));
    expect(fake.called(api.groups.share).map((c) => c.args)).toEqual([{ groupId: "g1", bookId: "b1", note: "yazım hatalarına bak" }]);
    expect(fake.called(api.groups.unshare).map((c) => c.args)).toEqual([{ groupId: "g2", bookId: "b1" }]);
  });

  test("without a note, none is sent", async () => {
    fake.query(api.groups.forBook, [row("g1", "Cumartesi", false)]);
    const { user } = renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Paylaş" }));
    expect(fake.called(api.groups.share).map((c) => c.args)).toEqual([{ groupId: "g1", bookId: "b1", note: undefined }]);
  });

  test("a refused share is reported", async () => {
    fake.query(api.groups.forBook, [row("g1", "Cumartesi", false)]);
    fake.handle(api.groups.share, () => {
      throw new Error("Yazı paylaşmak için grupta en az iki kişi olmalı.");
    });
    const { user } = renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    await open(user);
    await user.click(screen.getByRole("button", { name: "Paylaş" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("en az iki kişi");
  });

  test("with no groups it points to the groups page", async () => {
    fake.query(api.groups.forBook, []);
    const { user } = renderApp(<ShareToGroups bookId={"b1" as never} className="tool" />);
    const dialog = await open(user);
    expect(within(dialog).getByRole("link", { name: "Yeni grup kur" })).toHaveAttribute("href", "/groups");
    expect(within(dialog).queryByRole("listitem")).toBeNull();
  });
});
