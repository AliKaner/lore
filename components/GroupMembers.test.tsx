import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import GroupMembers, { type Group } from "@/components/GroupMembers";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { router } from "@/components/testing/router";

const DAY = 24 * 60 * 60 * 1000;
const member = (userId: string, username: string, over: Record<string, unknown> = {}) =>
  ({ userId, username, owner: false, pending: false, expiresAt: null, ...over }) as Group["members"][number];

function group(over: Partial<Group> = {}) {
  const members = [member("u1", "sahip", { owner: true }), member("u2", "ada"), member("u3", "deniz", { pending: true, expiresAt: Date.now() + 4.5 * DAY })];
  return {
    _id: "g1",
    name: "Cumartesi",
    description: null,
    isOwner: true,
    createdAt: 0,
    members,
    books: [],
    acceptedCount: 2,
    maxMembers: 12,
    ...over,
  } as unknown as Group;
}

const viewer = (id: string, username: string) => fake.query(api.users.me, { _id: id, username });

describe("GroupMembers", () => {
  test("the owner sees pending invitations and can withdraw them or remove members", async () => {
    viewer("u1", "sahip");
    const { user } = renderApp(<GroupMembers group={group()} />);
    const [owner, ada, deniz] = screen.getAllByRole("listitem");
    expect(owner).toHaveTextContent("@sahip");
    expect(within(owner).queryByRole("button")).toBeNull();
    expect(deniz).toHaveTextContent("davet bekliyor");
    expect(deniz).toHaveTextContent("5 gün kaldı");
    await user.click(within(ada).getByRole("button", { name: "Çıkar" }));
    await user.click(within(deniz).getByRole("button", { name: "Daveti geri çek" }));
    expect(fake.called(api.groups.removeMember).map((c) => c.args)).toEqual([
      { groupId: "g1", userId: "u2" },
      { groupId: "g1", userId: "u3" },
    ]);
  });

  test("the owner can invite by username, with a leading @ dropped", async () => {
    viewer("u1", "sahip");
    const { user } = renderApp(<GroupMembers group={group()} />);
    const submit = screen.getByRole("button", { name: "Davet et" });
    expect(submit).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "Kullanıcı adı" }), "@mert");
    await user.click(submit);
    expect(fake.called(api.groups.invite).map((c) => c.args)).toEqual([{ groupId: "g1", username: "mert" }]);
  });

  test("a failed invitation is reported", async () => {
    viewer("u1", "sahip");
    fake.handle(api.groups.invite, () => {
      throw new Error("Bir grupta en fazla 12 kişi olabilir.");
    });
    const { user } = renderApp(<GroupMembers group={group()} />);
    await user.type(screen.getByRole("textbox", { name: "Kullanıcı adı" }), "mert");
    await user.click(screen.getByRole("button", { name: "Davet et" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("en fazla 12 kişi");
  });

  test("a full group (people and open invitations together) takes no more invitations", () => {
    viewer("u1", "sahip");
    const people = Array.from({ length: 11 }, (_, i) => member(`m${i}`, `uye${i}`, i === 0 ? { owner: true } : {}));
    renderApp(<GroupMembers group={group({ members: [...people, member("p1", "bekleyen", { pending: true, expiresAt: Date.now() + DAY })] })} />);
    expect(screen.getByText("12 / 12 kişi")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText(/Grup dolu/)).toBeInTheDocument();
  });

  test("a member sees neither the owner's controls nor the invite form, and leaves after confirming", async () => {
    viewer("u2", "ada");
    const members = [member("u1", "sahip", { owner: true }), member("u2", "ada")];
    const { user } = renderApp(<GroupMembers group={group({ isOwner: false, members })} />);
    expect(screen.queryByRole("button", { name: "Çıkar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Daveti geri çek" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Gruptan ayrıl" }));
    expect(fake.called(api.groups.removeMember)).toHaveLength(0);
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Evet, ayrıl" }));
    expect(fake.called(api.groups.removeMember).map((c) => c.args)).toEqual([{ groupId: "g1", userId: "u2" }]);
    expect(router.push).toHaveBeenCalledWith("/groups");
  });

  test("backing out of leaving changes nothing", async () => {
    viewer("u2", "ada");
    const members = [member("u1", "sahip", { owner: true }), member("u2", "ada")];
    const { user } = renderApp(<GroupMembers group={group({ isOwner: false, members })} />);
    await user.click(screen.getByRole("button", { name: "Gruptan ayrıl" }));
    await user.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(fake.called(api.groups.removeMember)).toHaveLength(0);
  });
});
