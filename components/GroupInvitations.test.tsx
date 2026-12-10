import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import GroupInvitations from "@/components/GroupInvitations";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const DAY = 24 * 60 * 60 * 1000;
const invite = (groupId: string, name: string, over: Record<string, unknown> = {}) => ({
  groupId,
  name,
  description: null,
  ownerName: "sahip",
  invitedAt: Date.now() - 2 * DAY,
  expiresAt: Date.now() + 28 * DAY,
  ...over,
});

describe("GroupInvitations", () => {
  test("shows nothing without invitations", () => {
    fake.query(api.groups.invitations, []);
    renderApp(<GroupInvitations />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  test("lists each invitation with its group, its owner and the days left", () => {
    fake.query(api.groups.invitations, [invite("g1", "Cumartesi"), invite("g2", "Pazar", { ownerName: "ada", expiresAt: Date.now() + 2.5 * DAY })]);
    renderApp(<GroupInvitations />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("Cumartesi");
    expect(first).toHaveTextContent("@sahip seni davet etti");
    expect(second).toHaveTextContent("Pazar");
    expect(second).toHaveTextContent("@ada");
    expect(second).toHaveTextContent("3 gün kaldı");
  });

  test("Accept and Decline each answer for their own group only", async () => {
    fake.query(api.groups.invitations, [invite("g1", "Cumartesi"), invite("g2", "Pazar")]);
    const { user } = renderApp(<GroupInvitations />);
    const [first, second] = screen.getAllByRole("listitem");
    await user.click(within(first).getByRole("button", { name: "Kabul et" }));
    await user.click(within(second).getByRole("button", { name: "Reddet" }));
    expect(fake.called(api.groups.accept).map((c) => c.args)).toEqual([{ groupId: "g1" }]);
    expect(fake.called(api.groups.decline).map((c) => c.args)).toEqual([{ groupId: "g2" }]);
  });

  test("when answering fails the reader is told", async () => {
    fake.query(api.groups.invitations, [invite("g1", "Cumartesi")]);
    fake.handle(api.groups.accept, () => {
      throw new Error("Bu davetin süresi dolmuş.");
    });
    const { user } = renderApp(<GroupInvitations />);
    await user.click(screen.getByRole("button", { name: "Kabul et" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu davetin süresi dolmuş.");
  });
});
