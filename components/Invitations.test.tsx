import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import Invitations from "@/components/Invitations";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const DAY = 24 * 60 * 60 * 1000;
const invite = (bookId: string, title: string, over: Record<string, unknown> = {}) => ({
  bookId,
  title,
  kind: "book",
  ownerName: "sahip",
  invitedAt: Date.now() - 2 * DAY,
  expiresAt: Date.now() + 28 * DAY,
  ...over,
});

describe("Invitations", () => {
  test("shows nothing without invitations", () => {
    fake.query(api.members.invitations, []);
    renderApp(<Invitations />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  test("lists each invitation with its writing, its owner and the days left", () => {
    fake.query(api.members.invitations, [invite("b1", "Kuzey"), invite("b2", "Güney", { ownerName: "ada", expiresAt: Date.now() + 2.5 * DAY })]);
    renderApp(<Invitations />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("Kuzey");
    expect(first).toHaveTextContent("@sahip");
    expect(second).toHaveTextContent("Güney");
    expect(second).toHaveTextContent("@ada");
    expect(second).toHaveTextContent("3 gün kaldı");
  });

  test("an invitation to a +18 writing carries its marks", () => {
    fake.query(api.members.invitations, [invite("b1", "Kuzey", { adult: true, smut: true }), invite("b2", "Güney", { adult: false, smut: false })]);
    renderApp(<Invitations />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("+18");
    expect(first).toHaveTextContent("Smut");
    expect(second).not.toHaveTextContent("+18");
  });

  test("Accept and Decline each answer for their own writing only", async () => {
    fake.query(api.members.invitations, [invite("b1", "Kuzey"), invite("b2", "Güney")]);
    const { user } = renderApp(<Invitations />);
    const [first, second] = screen.getAllByRole("listitem");
    await user.click(within(first).getByRole("button", { name: "Kabul et" }));
    await user.click(within(second).getByRole("button", { name: "Reddet" }));
    expect(fake.called(api.members.accept).map((c) => c.args)).toEqual([{ bookId: "b1" }]);
    expect(fake.called(api.members.decline).map((c) => c.args)).toEqual([{ bookId: "b2" }]);
  });

  test("when answering fails the writer is told", async () => {
    fake.query(api.members.invitations, [invite("b1", "Kuzey")]);
    fake.handle(api.members.accept, () => {
      throw new Error("Bu davetin süresi dolmuş.");
    });
    const { user } = renderApp(<Invitations />);
    await user.click(screen.getByRole("button", { name: "Kabul et" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu davetin süresi dolmuş.");
  });
});
