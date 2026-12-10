/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

const DAY = 24 * 60 * 60 * 1000;

// Clocks are frozen so that invitation expiry never depends on the machine.
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const tick = (ms = 1000) => vi.setSystemTime(Date.now() + ms);

async function world() {
  const { t, authApi } = setupTest(modules);
  const named = async (username: string) => {
    const user = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.runMutation(components.authUsername.public.setUsername, { userId: user.userId, username }));
    return { ...user, username };
  };
  type Person = Awaited<ReturnType<typeof named>>;
  const owner = await named("sahip");
  const ada = await named("ada");
  const bora = await named("bora");
  const cem = await named("cem");
  const stranger = await named("yabanci");

  // A person with a name but no session, for filling groups directly.
  const ghost = (username: string) =>
    t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
      await ctx.runMutation(components.authUsername.public.setUsername, { userId, username });
      return userId;
    });
  const book = (who: Person, title = "Kuzey") => who.t.mutation(api.books.create, { title, visibility: "private" });
  const seats = (groupId: Id<"readingGroups">) =>
    t.run((ctx) => ctx.db.query("groupMembers").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect());
  const shares = (groupId: Id<"readingGroups">) =>
    t.run((ctx) => ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect());
  const bells = (userId: Id<"users">) =>
    t.run((ctx) => ctx.db.query("notifications").withIndex("by_user", (q) => q.eq("userId", userId)).collect());
  const invite = (groupId: Id<"readingGroups">, who: Person) => owner.t.mutation(api.groups.invite, { groupId, username: who.username });
  // A group of the owner's with these people already accepted.
  const group = async (...members: Person[]) => {
    const groupId = await owner.t.mutation(api.groups.create, { name: "Okuma" });
    for (const member of members) {
      await invite(groupId, member);
      await member.t.mutation(api.groups.accept, { groupId });
    }
    return groupId;
  };
  // A group of someone else's, with direct rows (no rate limits, no bells).
  const foreignGroup = (ownerId: Id<"users">, accepted: Id<"users">[] = []) =>
    t.run(async (ctx) => {
      const groupId = await ctx.db.insert("readingGroups", { ownerId, name: "Başka", createdAt: Date.now() });
      for (const userId of [ownerId, ...accepted]) await ctx.db.insert("groupMembers", { groupId, userId, addedAt: Date.now(), status: "accepted" });
      return groupId;
    });
  return { t, owner, ada, bora, cem, stranger, ghost, book, seats, shares, bells, invite, group, foreignGroup };
}

describe("groups.create", () => {
  test("makes a group with the owner seated and accepted; name and description are trimmed", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "  Yazarlar  ", description: "  Her cuma  " });
    const row = await w.t.run((ctx) => ctx.db.get(groupId));
    expect(row).toMatchObject({ ownerId: w.owner.userId, name: "Yazarlar", description: "Her cuma" });
    expect(await w.seats(groupId)).toMatchObject([{ userId: w.owner.userId, status: "accepted" }]);

    const bare = await w.owner.t.mutation(api.groups.create, { name: "Boş", description: "   " });
    expect((await w.t.run((ctx) => ctx.db.get(bare)))?.description).toBeUndefined();
  });

  test("a name is required and capped at 60, a description at 300; nothing is stored when refused", async () => {
    const w = await world();
    await expect(w.owner.t.mutation(api.groups.create, { name: "   " })).rejects.toThrow("Grubun adını yaz.");
    await expect(w.owner.t.mutation(api.groups.create, { name: "a".repeat(61) })).rejects.toThrow("Grup adı en fazla 60 karakter olabilir.");
    await expect(w.owner.t.mutation(api.groups.create, { name: "x", description: "a".repeat(301) })).rejects.toThrow(
      "Açıklama en fazla 300 karakter olabilir.",
    );
    expect(await w.t.run((ctx) => ctx.db.query("readingGroups").collect())).toEqual([]);
    expect(await w.t.run((ctx) => ctx.db.query("groupMembers").collect())).toEqual([]);
    await w.owner.t.mutation(api.groups.create, { name: "a".repeat(60), description: "b".repeat(300) });
  });

  test("signed-out visitors cannot create", async () => {
    const w = await world();
    await expect(w.t.mutation(api.groups.create, { name: "x" })).rejects.toThrow("Giriş yapmalısın.");
  });

  test("groupCreate: five in a burst, the sixth is refused; the limit is per person", async () => {
    const w = await world();
    for (let i = 0; i < 5; i++) await w.owner.t.mutation(api.groups.create, { name: `G${i}` });
    await expect(w.owner.t.mutation(api.groups.create, { name: "G5" })).rejects.toThrow("Çok fazla grup kurdun");
    expect(await w.t.run((ctx) => ctx.db.query("readingGroups").collect())).toHaveLength(5);
    await w.ada.t.mutation(api.groups.create, { name: "Ada'nın" });
  });

  test("a person owns at most 10 groups", async () => {
    const w = await world();
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 10; i++) {
        const groupId = await ctx.db.insert("readingGroups", { ownerId: w.owner.userId, name: `G${i}`, createdAt: 1 });
        await ctx.db.insert("groupMembers", { groupId, userId: w.owner.userId, addedAt: 1, status: "accepted" });
      }
    });
    await expect(w.owner.t.mutation(api.groups.create, { name: "on birinci" })).rejects.toThrow("En fazla 10 grup kurabilirsin.");
    await w.ada.t.mutation(api.groups.create, { name: "başkası" });
  });

  test("a person sits in at most 20 groups: creating a 21st and accepting a 21st are both refused", async () => {
    const w = await world();
    for (let i = 0; i < 20; i++) {
      const hostId = await w.t.run((ctx) => ctx.db.insert("users", { xp: 0, level: 1 }));
      await w.foreignGroup(hostId, [w.owner.userId]);
    }
    await expect(w.owner.t.mutation(api.groups.create, { name: "yeni" })).rejects.toThrow("En fazla 20 grupta olabilirsin.");

    const open = await w.ada.t.mutation(api.groups.create, { name: "Davet" });
    await w.ada.t.mutation(api.groups.invite, { groupId: open, username: "sahip" });
    await expect(w.owner.t.mutation(api.groups.accept, { groupId: open })).rejects.toThrow("En fazla 20 grupta olabilirsin.");
    expect((await w.seats(open)).find((s) => s.userId === w.owner.userId)?.status).toBe("pending");
  });
});

describe("groups.invite", () => {
  test("only the group's owner invites: members, strangers, visitors and unknown groups are refused", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    for (const who of [w.ada, w.stranger]) {
      await expect(who.t.mutation(api.groups.invite, { groupId, username: "bora" })).rejects.toThrow("Üyeleri yalnızca grubun sahibi davet eder.");
    }
    await expect(w.t.mutation(api.groups.invite, { groupId, username: "bora" })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.seats(groupId)).toHaveLength(2);
    await w.t.run((ctx) => ctx.db.delete(groupId));
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" })).rejects.toThrow("Üyeleri yalnızca grubun sahibi davet eder.");
  });

  test("a pending seat grants nothing yet; the invitee is told once, even if asked again", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "@ada" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: " ada " });
    const seats = await w.seats(groupId);
    expect(seats.filter((s) => s.userId === w.ada.userId)).toMatchObject([{ status: "pending" }]);
    const rung = await w.bells(w.ada.userId);
    expect(rung).toHaveLength(1);
    expect(rung[0]).toMatchObject({ kind: "groupInvite", actorId: w.owner.userId, groupId, read: false });
    expect(await w.ada.t.query(api.groups.get, { groupId })).toBeNull();
    expect(await w.ada.t.query(api.groups.mine, {})).toEqual([]);
  });

  test("a blank name, an unknown name and one's own name are refused", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "  @ " })).rejects.toThrow("Bir kullanıcı adı yaz.");
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "kimsekimse" })).rejects.toThrow("Bu kullanıcı adıyla kimse yok.");
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "sahip" })).rejects.toThrow("Sen zaten bu grubun sahibisin.");
    expect(await w.seats(groupId)).toHaveLength(1);
  });

  test("inviting someone already in changes nothing", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    expect((await w.seats(groupId)).filter((s) => s.userId === w.ada.userId)).toMatchObject([{ status: "accepted" }]);
  });

  test("twelve people at most, live invitations counted: the thirteenth is refused", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Kalabalık" });
    await w.t.run(async (ctx) => {
      // 5 accepted + 5 pending, and the owner's own seat: 11 people.
      for (let i = 0; i < 10; i++) {
        const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("groupMembers", { groupId, userId, addedAt: Date.now(), status: i < 5 ? "accepted" : "pending" });
      }
    });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    expect(await w.seats(groupId)).toHaveLength(12);
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" })).rejects.toThrow("Bir grupta en fazla 12 kişi olabilir.");
    // Someone who is already in is not "one too many".
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
  });

  test("an invitation that lapsed makes way for a new one; the stale row is swept", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Kalabalık" });
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 10; i++) {
        const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("groupMembers", { groupId, userId, addedAt: Date.now(), status: "pending" });
      }
    });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    // 11 pending + the owner = 12 live: full until a month passes.
    expect(await w.seats(groupId)).toHaveLength(12);
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" })).rejects.toThrow("Bir grupta en fazla 12 kişi olabilir.");

    tick(30 * DAY + 1);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" });
    const left = await w.seats(groupId);
    expect(left.map((s) => s.userId).sort()).toEqual([w.owner.userId, w.cem.userId].sort());
  });

  test("groupInvite: ten invitations in a burst, the eleventh is refused", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    for (let i = 0; i < 10; i++) await w.ghost(`kisi${i}`);
    for (let i = 0; i < 10; i++) await w.owner.t.mutation(api.groups.invite, { groupId, username: `kisi${i}` });
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" })).rejects.toThrow("Çok fazla davet gönderdin");
  });

  test("groupReinvite: the same person can be invited twice after answering, the third time is too soon", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    for (let i = 0; i < 2; i++) {
      await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
      await w.ada.t.mutation(api.groups.decline, { groupId });
    }
    await expect(w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" })).rejects.toThrow("Bu kişiyi çok sık davet ettin");
    expect(await w.seats(groupId)).toHaveLength(1);
    // Someone else is a different pair.
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
  });
});

describe("invitations: expiry, accept, decline", () => {
  test("invitations lists what waits for the viewer, newest first, with the month's deadline", async () => {
    const w = await world();
    const first = await w.owner.t.mutation(api.groups.create, { name: "Birinci", description: "ilk" });
    const second = await w.owner.t.mutation(api.groups.create, { name: "İkinci" });
    await w.owner.t.mutation(api.groups.invite, { groupId: first, username: "ada" });
    tick(5000);
    await w.owner.t.mutation(api.groups.invite, { groupId: second, username: "ada" });
    const at = (await w.seats(first)).find((s) => s.userId === w.ada.userId)!.addedAt;
    const list = await w.ada.t.query(api.groups.invitations, {});
    expect(list.map((i) => i.name)).toEqual(["İkinci", "Birinci"]);
    expect(list[1]).toEqual({ groupId: first, name: "Birinci", description: "ilk", ownerName: "sahip", invitedAt: at, expiresAt: at + 30 * DAY });
    expect(list[0].description).toBeNull();
    expect(await w.stranger.t.query(api.groups.invitations, {})).toEqual([]);
    expect(await w.t.query(api.groups.invitations, {})).toEqual([]);
  });

  test("accepting seats the invitee, tells the owner once, and clears the invitation's bell entry", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    await w.ada.t.mutation(api.groups.accept, { groupId });
    expect((await w.seats(groupId)).find((s) => s.userId === w.ada.userId)?.status).toBe("accepted");
    expect(await w.bells(w.ada.userId)).toEqual([]);
    expect(await w.ada.t.query(api.groups.invitations, {})).toEqual([]);
    const owner = await w.bells(w.owner.userId);
    expect(owner).toHaveLength(1);
    expect(owner[0]).toMatchObject({ kind: "groupJoined", actorId: w.ada.userId, groupId });
    await expect(w.ada.t.mutation(api.groups.accept, { groupId })).rejects.toThrow("Bu davet artık geçerli değil.");
  });

  test("only an actual invitee accepts; the owner, strangers and visitors cannot", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    for (const who of [w.owner, w.stranger]) {
      await expect(who.t.mutation(api.groups.accept, { groupId })).rejects.toThrow("Bu davet artık geçerli değil.");
    }
    await expect(w.t.mutation(api.groups.accept, { groupId })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.seats(groupId)).toHaveLength(1);
  });

  test("an invitation lapses after 30 days: accept is refused, it vanishes from lists, a new one can be sent", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    tick(30 * DAY - 1000);
    expect(await w.ada.t.query(api.groups.invitations, {})).toHaveLength(1);
    tick(1001);
    expect(await w.ada.t.query(api.groups.invitations, {})).toEqual([]);
    const seenByOwner = await w.owner.t.query(api.groups.get, { groupId });
    expect(seenByOwner?.members.map((m) => m.username)).toEqual(["sahip"]);
    await expect(w.ada.t.mutation(api.groups.accept, { groupId })).rejects.toThrow("Bu davetin süresi dolmuş.");
    expect((await w.seats(groupId)).find((s) => s.userId === w.ada.userId)?.status).toBe("pending");

    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    expect(await w.seats(groupId)).toHaveLength(2);
    await w.ada.t.mutation(api.groups.accept, { groupId });
    expect(await w.ada.t.query(api.groups.get, { groupId })).not.toBeNull();
  });

  test("declining deletes the invitation and its bell entry, and grants nothing; an accepted member cannot 'decline'", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
    await w.bora.t.mutation(api.groups.accept, { groupId });
    await w.ada.t.mutation(api.groups.decline, { groupId });
    expect((await w.seats(groupId)).map((s) => s.userId)).not.toContain(w.ada.userId);
    expect(await w.bells(w.ada.userId)).toEqual([]);
    expect(await w.ada.t.query(api.groups.get, { groupId })).toBeNull();
    expect(await w.owner.t.query(api.notifications.list, {})).toMatchObject([{ kind: "groupJoined" }]);

    await expect(w.ada.t.mutation(api.groups.decline, { groupId })).rejects.toThrow("Bu davet artık geçerli değil.");
    await expect(w.bora.t.mutation(api.groups.decline, { groupId })).rejects.toThrow("Bu davet artık geçerli değil.");
    expect((await w.seats(groupId)).map((s) => s.userId)).toContain(w.bora.userId);
  });
});

describe("groups.removeMember", () => {
  test("the owner removes a member or cancels an invitation; nobody else removes another", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" });
    await expect(w.ada.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId })).rejects.toThrow("Üyeleri yalnızca grubun sahibi çıkarır.");
    await expect(w.stranger.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId })).rejects.toThrow("Üyeleri yalnızca grubun sahibi çıkarır.");
    await expect(w.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.seats(groupId)).toHaveLength(4);

    await w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId });
    await w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.cem.userId });
    expect((await w.seats(groupId)).map((s) => s.userId).sort()).toEqual([w.owner.userId, w.ada.userId].sort());
    // Nothing there to remove is not an error.
    expect(await w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId })).toBeNull();
  });

  test("a member may leave; the group's owner may not, and cannot remove their own seat", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    await expect(w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.owner.userId })).rejects.toThrow(
      "Grubun sahibi gruptan ayrılamaz",
    );
    await expect(w.ada.t.mutation(api.groups.removeMember, { groupId, userId: w.owner.userId })).rejects.toThrow("Üyeleri yalnızca grubun sahibi çıkarır.");
    expect((await w.seats(groupId)).map((s) => s.userId)).toContain(w.owner.userId);

    await w.ada.t.mutation(api.groups.removeMember, { groupId, userId: w.ada.userId });
    expect((await w.seats(groupId)).map((s) => s.userId)).toEqual([w.owner.userId]);
    expect(await w.ada.t.query(api.groups.get, { groupId })).toBeNull();
    expect(await w.ada.t.query(api.groups.mine, {})).toEqual([]);
  });

  test("a group that does not exist is reported", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.remove, { groupId });
    await expect(w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.ada.userId })).rejects.toThrow("Grup bulunamadı.");
  });

  test("leaving takes the member's shares and bell entries of that group, nobody else's, nor those of other groups", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    const other = await w.foreignGroup(w.owner.userId, [w.ada.userId]);
    const adas = await w.book(w.ada, "Ada'nın");
    const adasToo = await w.book(w.ada, "Ada'nın ikincisi");
    const boras = await w.book(w.bora, "Bora'nın");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: adas });
    await w.bora.t.mutation(api.groups.share, { groupId, bookId: boras });
    await w.t.run((ctx) => ctx.db.insert("groupBooks", { groupId: other, bookId: adasToo, sharedBy: w.ada.userId, sharedAt: 1 }));
    expect((await w.bells(w.ada.userId)).some((b) => b.groupId === groupId)).toBe(true);
    await w.t.run((ctx) => ctx.db.insert("notifications", { userId: w.ada.userId, kind: "groupInvite", actorId: w.owner.userId, groupId: other, read: false, createdAt: 1 }));
    const boraBells = (await w.bells(w.bora.userId)).length;

    await w.ada.t.mutation(api.groups.removeMember, { groupId, userId: w.ada.userId });

    expect((await w.shares(groupId)).map((s) => s.bookId)).toEqual([boras]);
    expect((await w.shares(other)).map((s) => s.bookId)).toEqual([adasToo]);
    expect((await w.bells(w.ada.userId)).map((b) => b.groupId)).toEqual([other]);
    expect(await w.bells(w.bora.userId)).toHaveLength(boraBells);
    expect(await w.t.run((ctx) => ctx.db.get(adas))).not.toBeNull();
  });

  test("the owner removing a member clears what they shared as well", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    const adas = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: adas });
    await w.owner.t.mutation(api.groups.removeMember, { groupId, userId: w.ada.userId });
    expect(await w.shares(groupId)).toEqual([]);
  });
});

describe("groups.remove", () => {
  test("only the owner deletes a group; everything hanging off it goes, other groups and the writings stay", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    const kept = await w.group(w.ada);
    const adas = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: adas });
    await w.ada.t.mutation(api.groups.share, { groupId: kept, bookId: adas });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" });

    for (const who of [w.ada, w.stranger]) {
      await expect(who.t.mutation(api.groups.remove, { groupId })).rejects.toThrow("Grubu yalnızca sahibi siler.");
    }
    await expect(w.t.mutation(api.groups.remove, { groupId })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.seats(groupId)).toHaveLength(4);

    await w.owner.t.mutation(api.groups.remove, { groupId });
    expect(await w.t.run((ctx) => ctx.db.get(groupId))).toBeNull();
    expect(await w.seats(groupId)).toEqual([]);
    expect(await w.shares(groupId)).toEqual([]);
    expect(await w.t.run((ctx) => ctx.db.query("notifications").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect())).toEqual([]);
    // A deleted group's invitation is gone for the invitee too.
    expect(await w.cem.t.query(api.groups.invitations, {})).toEqual([]);

    expect(await w.t.run((ctx) => ctx.db.get(kept))).not.toBeNull();
    expect(await w.seats(kept)).toHaveLength(2);
    expect(await w.shares(kept)).toHaveLength(1);
    expect(await w.t.run((ctx) => ctx.db.get(adas))).not.toBeNull();
    // Deleting again is harmless.
    expect(await w.owner.t.mutation(api.groups.remove, { groupId })).toBeNull();
  });

  test("a group too big for one pass is emptied at once for its members and finished in the background", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 201; i++) {
        await ctx.db.insert("notifications", { userId: w.ada.userId, kind: "groupInvite", actorId: w.owner.userId, groupId, read: true, createdAt: i });
      }
    });
    await w.owner.t.mutation(api.groups.remove, { groupId });
    expect(await w.seats(groupId)).toEqual([]);
    expect(await w.t.run((ctx) => ctx.db.get(groupId))).not.toBeNull();
    expect(await w.ada.t.query(api.groups.get, { groupId })).toBeNull();

    await w.t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await w.t.run((ctx) => ctx.db.get(groupId))).toBeNull();
    expect(await w.t.run((ctx) => ctx.db.query("notifications").withIndex("by_group", (q) => q.eq("groupId", groupId)).collect())).toEqual([]);
  });
});

describe("groups.share and unshare", () => {
  test("a member shares their own writing; everyone else in the group is told, nobody is told of their own doing", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" });
    const bookId = await w.book(w.ada, "Kuzey");
    const before = (await w.bells(w.ada.userId)).length;
    await w.ada.t.mutation(api.groups.share, { groupId, bookId, note: "  Sadece yazım hatalarına bak  " });

    expect(await w.shares(groupId)).toMatchObject([{ bookId, sharedBy: w.ada.userId, note: "Sadece yazım hatalarına bak" }]);
    for (const who of [w.owner, w.bora]) {
      const rung = (await w.bells(who.userId)).filter((b) => b.kind === "groupBook");
      expect(rung).toHaveLength(1);
      expect(rung[0]).toMatchObject({ actorId: w.ada.userId, groupId, bookId, read: false });
    }
    expect(await w.bells(w.ada.userId)).toHaveLength(before);
    // A merely invited person is not in yet, so is not told.
    expect((await w.bells(w.cem.userId)).map((b) => b.kind)).toEqual(["groupInvite"]);
  });

  test("the bell list shows the group and the writing; a share, unshare and share again stays one unread entry", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const bookId = await w.book(w.ada, "Kuzey");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId });
    await w.ada.t.mutation(api.groups.unshare, { groupId, bookId });
    await w.ada.t.mutation(api.groups.share, { groupId, bookId });
    const list = await w.owner.t.query(api.notifications.list, {});
    expect(list.filter((n) => n.kind === "groupBook")).toEqual([
      expect.objectContaining({ actorName: "ada", groupId, groupName: "Okuma", bookId, bookTitle: "Kuzey", chapterId: null, read: false }),
    ]);
    const joined = list.find((n) => n.kind === "groupJoined");
    expect(joined).toMatchObject({ actorName: "ada", groupId, groupName: "Okuma", bookId: null, bookTitle: null });
    const invite = (await w.ada.t.query(api.notifications.list, {})).find((n) => n.kind === "groupInvite");
    expect(invite).toBeUndefined();
  });

  test("the invitation's bell entry carries the group and who invited", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    expect(await w.ada.t.query(api.notifications.list, {})).toMatchObject([
      { kind: "groupInvite", actorId: w.owner.userId, actorName: "sahip", groupId, groupName: "Okuma", bookId: null },
    ]);
    // Once the group is gone the entry is not shown at all.
    await w.t.run((ctx) => ctx.db.delete(groupId));
    expect(await w.ada.t.query(api.notifications.list, {})).toEqual([]);
  });

  test("only an accepted member shares: strangers, invitees, ex-members and visitors are refused", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
    const mine = await w.book(w.stranger);
    const boras = await w.book(w.bora);
    for (const [who, bookId] of [[w.stranger, mine], [w.bora, boras]] as const) {
      await expect(who.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("Yazı paylaşmak için grubun üyesi olmalısın.");
    }
    await expect(w.t.mutation(api.groups.share, { groupId, bookId: mine })).rejects.toThrow("Giriş yapmalısın.");
    await w.bora.t.mutation(api.groups.accept, { groupId });
    await w.bora.t.mutation(api.groups.removeMember, { groupId, userId: w.bora.userId });
    await expect(w.bora.t.mutation(api.groups.share, { groupId, bookId: boras })).rejects.toThrow("Yazı paylaşmak için grubun üyesi olmalısın.");
    expect(await w.shares(groupId)).toEqual([]);
  });

  test("only one's own writing, not someone else's, not one in the trash, not one that is gone", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const owners = await w.book(w.owner);
    const trashed = await w.book(w.ada, "Çöp");
    const gone = await w.book(w.ada, "Gitti");
    await w.ada.t.mutation(api.books.remove, { bookId: trashed });
    await w.t.run((ctx) => ctx.db.delete(gone));
    for (const bookId of [owners, trashed, gone]) {
      await expect(w.ada.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("Yalnızca kendi yazını paylaşabilirsin.");
    }
    // The group's own owner shares only their own writings too.
    const adas = await w.book(w.ada);
    await expect(w.owner.t.mutation(api.groups.share, { groupId, bookId: adas })).rejects.toThrow("Yalnızca kendi yazını paylaşabilirsin.");
    expect(await w.shares(groupId)).toEqual([]);
  });

  test("a co-author who is not the owner of the writing cannot share it", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const bookId = await w.book(w.ada);
    await w.t.run((ctx) => ctx.db.insert("bookMembers", { bookId, userId: w.owner.userId, addedAt: 1, status: "accepted" }));
    await expect(w.owner.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("Yalnızca kendi yazını paylaşabilirsin.");
  });

  test("a group needs two accepted people before anything is shared", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Yalnız" });
    const bookId = await w.book(w.owner);
    await expect(w.owner.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("en az iki kişi olmalı");
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    await expect(w.owner.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("en az iki kişi olmalı");
    await w.ada.t.mutation(api.groups.accept, { groupId });
    await w.owner.t.mutation(api.groups.share, { groupId, bookId });
    expect(await w.shares(groupId)).toHaveLength(1);
  });

  test("a note is capped at 200 characters, trimmed, and a blank one is no note", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const [a, b, c] = [await w.book(w.ada, "A"), await w.book(w.ada, "B"), await w.book(w.ada, "C")];
    await expect(w.ada.t.mutation(api.groups.share, { groupId, bookId: a, note: "x".repeat(201) })).rejects.toThrow(
      "Paylaşım notu en fazla 200 karakter olabilir.",
    );
    expect(await w.shares(groupId)).toEqual([]);
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: a, note: ` ${"x".repeat(200)} ` });
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: b, note: "   " });
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: c });
    const rows = await w.shares(groupId);
    expect(rows.map((r) => r.note?.length)).toEqual([200, undefined, undefined]);
  });

  test("sharing again changes nothing: no second row, the old note stays, nobody is told twice", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const bookId = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.share, { groupId, bookId, note: "ilk" });
    await w.owner.t.mutation(api.notifications.markAllRead, {});
    await w.ada.t.mutation(api.groups.share, { groupId, bookId, note: "ikinci" });
    expect(await w.shares(groupId)).toMatchObject([{ note: "ilk" }]);
    expect((await w.bells(w.owner.userId)).filter((b) => b.kind === "groupBook" && !b.read)).toEqual([]);
  });

  test("a writing may sit in several groups, and each share is its own row", async () => {
    const w = await world();
    const one = await w.group(w.ada);
    const two = await w.group(w.bora);
    const bookId = await w.book(w.owner);
    await w.owner.t.mutation(api.groups.share, { groupId: one, bookId });
    await w.owner.t.mutation(api.groups.share, { groupId: two, bookId });
    expect(await w.shares(one)).toHaveLength(1);
    expect(await w.shares(two)).toHaveLength(1);
  });

  test("a group holds at most 60 writings", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const bookId = await w.book(w.ada);
    const filler = await w.book(w.ada, "Dolgu");
    await w.t.run(async (ctx) => {
      for (let i = 0; i < 60; i++) await ctx.db.insert("groupBooks", { groupId, bookId: filler, sharedBy: w.ada.userId, sharedAt: i });
    });
    await expect(w.ada.t.mutation(api.groups.share, { groupId, bookId })).rejects.toThrow("Bir grupta en fazla 60 yazı paylaşılabilir.");
  });

  test("groupShare: ten new shares in a burst, the eleventh is refused; sharing one again costs nothing", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const ids = await w.t.run(async (ctx) => {
      const out: Id<"books">[] = [];
      for (let i = 0; i < 11; i++) {
        out.push(await ctx.db.insert("books", { title: `K${i}`, ownerId: w.ada.userId, visibility: "private", likeCount: 0, shareCount: 0, createdAt: 1 }));
      }
      return out;
    });
    for (const bookId of ids.slice(0, 10)) await w.ada.t.mutation(api.groups.share, { groupId, bookId });
    await expect(w.ada.t.mutation(api.groups.share, { groupId, bookId: ids[10] })).rejects.toThrow("Çok fazla yazı paylaştın");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: ids[0] });
    expect(await w.shares(groupId)).toHaveLength(10);
  });

  test("unshare: by the one who shared, or by the group's owner; not by another member, a stranger or a visitor", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    const a = await w.book(w.ada, "A");
    const b = await w.book(w.ada, "B");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: a });
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: b });
    for (const who of [w.bora, w.stranger]) {
      await expect(who.t.mutation(api.groups.unshare, { groupId, bookId: a })).rejects.toThrow("Paylaşımı yalnızca yazının sahibi ya da grubun sahibi kaldırır.");
    }
    await expect(w.t.mutation(api.groups.unshare, { groupId, bookId: a })).rejects.toThrow("Giriş yapmalısın.");
    expect(await w.shares(groupId)).toHaveLength(2);

    await w.ada.t.mutation(api.groups.unshare, { groupId, bookId: a });
    await w.owner.t.mutation(api.groups.unshare, { groupId, bookId: b });
    expect(await w.shares(groupId)).toEqual([]);
    expect(await w.t.run((ctx) => ctx.db.get(a))).not.toBeNull();
    // Nothing shared is not an error, whoever asks.
    expect(await w.stranger.t.mutation(api.groups.unshare, { groupId, bookId: a })).toBeNull();
  });
});

describe("groups.mine", () => {
  test("lists the groups the viewer sits in, with counts; invitations and other people's groups are not in it", async () => {
    const w = await world();
    const groupId = await w.owner.t.mutation(api.groups.create, { name: "Okuma", description: "Cuma" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "ada" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
    await w.ada.t.mutation(api.groups.accept, { groupId });
    const bookId = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.share, { groupId, bookId });

    const adas = await w.ada.t.query(api.groups.mine, {});
    expect(adas).toEqual([
      { _id: groupId, name: "Okuma", description: "Cuma", ownerName: "sahip", isOwner: false, memberCount: 2, bookCount: 1, createdAt: expect.any(Number) },
    ]);
    expect(await w.owner.t.query(api.groups.mine, {})).toMatchObject([{ isOwner: true, memberCount: 2 }]);
    expect(await w.bora.t.query(api.groups.mine, {})).toEqual([]);
    expect(await w.stranger.t.query(api.groups.mine, {})).toEqual([]);
    expect(await w.t.query(api.groups.mine, {})).toEqual([]);
  });
});

describe("groups.get", () => {
  test("only accepted members see a group: strangers, invitees, the declined and visitors get null", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "cem" });
    await w.cem.t.mutation(api.groups.decline, { groupId });
    for (const who of [w.stranger, w.bora, w.cem, { t: w.t }]) expect(await who.t.query(api.groups.get, { groupId })).toBeNull();
    expect(await w.ada.t.query(api.groups.get, { groupId })).not.toBeNull();
    await w.t.run((ctx) => ctx.db.delete(groupId));
    expect(await w.ada.t.query(api.groups.get, { groupId })).toBeNull();
  });

  test("the owner sees who is merely invited (with the deadline); a member sees accepted people only", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    tick();
    await w.owner.t.mutation(api.groups.invite, { groupId, username: "bora" });
    const invitedAt = (await w.seats(groupId)).find((s) => s.userId === w.bora.userId)!.addedAt;
    const asOwner = await w.owner.t.query(api.groups.get, { groupId });
    expect(asOwner).toMatchObject({ _id: groupId, name: "Okuma", isOwner: true, acceptedCount: 2, maxMembers: 12 });
    expect(asOwner?.members).toEqual([
      { userId: w.owner.userId, username: "sahip", owner: true, pending: false, expiresAt: null },
      { userId: w.ada.userId, username: "ada", owner: false, pending: false, expiresAt: null },
      { userId: w.bora.userId, username: "bora", owner: false, pending: true, expiresAt: invitedAt + 30 * DAY },
    ]);
    const asMember = await w.ada.t.query(api.groups.get, { groupId });
    expect(asMember).toMatchObject({ isOwner: false, acceptedCount: 2 });
    expect(asMember?.members.map((m) => m.username)).toEqual(["sahip", "ada"]);
    expect(JSON.stringify(asMember)).not.toContain(w.bora.userId);
  });

  test("shared writings: newest first, the sharer's name and note; suggestion counts only on the viewer's own", async () => {
    const w = await world();
    const groupId = await w.group(w.ada, w.bora);
    const adas = await w.book(w.ada, "Ada'nın");
    const boras = await w.book(w.bora, "Bora'nın");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: adas, note: "bak" });
    tick();
    await w.bora.t.mutation(api.groups.share, { groupId, bookId: boras });
    const chapterId = await w.t.run((ctx) =>
      ctx.db.insert("chapters", { bookId: adas, authorId: w.ada.userId, title: "B", content: "{}", order: 0, isCanonical: true, status: "published", likeCount: 0, shareCount: 0, createdAt: 1 }),
    );
    await w.t.run(async (ctx) => {
      const base = { bookId: adas, chapterId, userId: w.bora.userId, quote: "q", before: "", body: "", createdAt: 1 };
      await ctx.db.insert("notes", { ...base, suggestion: "s", resolved: false });
      await ctx.db.insert("notes", { ...base, suggestion: "s2", resolved: false });
      await ctx.db.insert("notes", { ...base, suggestion: "answered", resolved: true, outcome: "accepted" });
      await ctx.db.insert("notes", { ...base, body: "plain note", resolved: false });
    });

    const asAda = await w.ada.t.query(api.groups.get, { groupId });
    expect(asAda?.books).toEqual([
      expect.objectContaining({ bookId: boras, title: "Bora'nın", sharedByName: "bora", mine: false, openSuggestions: null, note: null, kind: "book" }),
      expect.objectContaining({ bookId: adas, title: "Ada'nın", sharedByName: "ada", mine: true, openSuggestions: 2, note: "bak" }),
    ]);
    const asBora = await w.bora.t.query(api.groups.get, { groupId });
    expect(asBora?.books.map((b) => [b.title, b.openSuggestions])).toEqual([["Bora'nın", 0], ["Ada'nın", null]]);
  });

  test("a writing in the trash or deleted is not listed", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const a = await w.book(w.ada, "A");
    const b = await w.book(w.ada, "B");
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: a });
    await w.ada.t.mutation(api.groups.share, { groupId, bookId: b });
    await w.ada.t.mutation(api.books.remove, { bookId: a });
    await w.t.run((ctx) => ctx.db.delete(b));
    expect((await w.owner.t.query(api.groups.get, { groupId }))?.books).toEqual([]);
  });
});

describe("groups.forBook", () => {
  test("shows the owner their accepted groups and whether the writing sits in each; nobody else sees it", async () => {
    const w = await world();
    const one = await w.group(w.ada);
    const two = await w.foreignGroup(w.bora.userId, [w.ada.userId]);
    const pending = await w.foreignGroup(w.bora.userId);
    await w.t.run((ctx) => ctx.db.insert("groupMembers", { groupId: pending, userId: w.ada.userId, addedAt: Date.now(), status: "pending" }));
    const bookId = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.share, { groupId: one, bookId, note: "bak" });

    const rows = await w.ada.t.query(api.groups.forBook, { bookId });
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(expect.arrayContaining([
      { groupId: one, name: "Okuma", shared: true, note: "bak" },
      { groupId: two, name: "Başka", shared: false, note: null },
    ]));
    for (const who of [w.owner, w.stranger, { t: w.t }]) expect(await who.t.query(api.groups.forBook, { bookId })).toBeNull();
    await w.t.run((ctx) => ctx.db.delete(bookId));
    expect(await w.ada.t.query(api.groups.forBook, { bookId })).toBeNull();
  });

  test("a group the owner left no longer shows", async () => {
    const w = await world();
    const groupId = await w.group(w.ada);
    const bookId = await w.book(w.ada);
    await w.ada.t.mutation(api.groups.removeMember, { groupId, userId: w.ada.userId });
    expect(await w.ada.t.query(api.groups.forBook, { bookId })).toEqual([]);
  });
});
