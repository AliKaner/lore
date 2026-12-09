/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

afterEach(() => {
  vi.useRealTimers();
});

async function people() {
  const { t, authApi } = setupTest(modules);
  const alice = await signInAsNewUser(t, authApi);
  const bob = await signInAsNewUser(t, authApi);
  const carol = await signInAsNewUser(t, authApi);
  return { t, alice, bob, carol };
}

const text = (body: string) => ({ kind: "text" as const, body });

const memberRow = (t: Awaited<ReturnType<typeof people>>["t"], userId: Id<"users">) =>
  t.run((ctx) => ctx.db.query("roomMembers").withIndex("by_user", (q) => q.eq("userId", userId)).unique());

describe("heartbeat", () => {
  test("updates the caller's word count and last-seen, and leaves where they started alone", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const { t, alice, bob } = await people();
    const { code } = await alice.t.mutation(api.rooms.create, { words: 100 });
    await bob.t.mutation(api.rooms.join, { code, words: 40 });

    vi.setSystemTime(1_005_000);
    await alice.t.mutation(api.rooms.heartbeat, { words: 175 });

    expect(await memberRow(t, alice.userId)).toMatchObject({ words: 175, startWords: 100, lastSeenAt: 1_005_000 });
    // Bob's seat is untouched.
    const bobSeat = await memberRow(t, bob.userId);
    expect(bobSeat).toMatchObject({ words: 40, startWords: 40 });
    expect(bobSeat!.lastSeenAt).toBeLessThan(1_005_000);

    const view = await bob.t.query(api.rooms.mine, {});
    const seenAlice = view?.members.find((m) => !m.isMe);
    expect(seenAlice).toMatchObject({ words: 175, startWords: 100, lastSeenAt: 1_005_000 });
  });

  test("a writer who is in no room beats quietly and creates nothing", async () => {
    const { t, alice } = await people();
    expect(await alice.t.mutation(api.rooms.heartbeat, { words: 10 })).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("roomMembers").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("writingRooms").collect())).toEqual([]);
  });

  test("after leaving, a late heartbeat does not seat the writer again", async () => {
    const { t, alice, bob } = await people();
    const { code } = await alice.t.mutation(api.rooms.create, { words: 0 });
    await bob.t.mutation(api.rooms.join, { code, words: 0 });
    await bob.t.mutation(api.rooms.leave, {});
    await bob.t.mutation(api.rooms.heartbeat, { words: 500 });
    expect(await memberRow(t, bob.userId)).toBeNull();
    expect(await alice.t.query(api.rooms.mine, {})).toMatchObject({ members: [{ isMe: true, words: 0 }] });
  });

  test("needs a sign-in", async () => {
    const { t } = await people();
    await expect(t.mutation(api.rooms.heartbeat, { words: 1 })).rejects.toThrow();
  });
});

describe("who may speak and listen", () => {
  test("signed-out callers cannot send", async () => {
    const { t, alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    await expect(t.mutation(api.rooms.sendMessage, text("selam"))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toEqual([]);
  });

  test("failing a password does not seat the writer, so they can neither speak nor listen", async () => {
    const { t, alice, bob } = await people();
    const { code } = await alice.t.mutation(api.rooms.create, { words: 0, password: "sır" });
    await alice.t.mutation(api.rooms.sendMessage, text("gizli toplantı"));

    const refused = await bob.t.mutation(api.rooms.join, { code, words: 0, password: "yanlış" });
    expect(refused.error).not.toBeNull();
    await expect(bob.t.mutation(api.rooms.sendMessage, text("içerdeyim"))).rejects.toThrow();
    expect(await bob.t.query(api.rooms.messages, {})).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toHaveLength(1);
  });

  test("a message always lands in the sender's own seat, and cannot name another room", async () => {
    const { t, alice, bob } = await people();
    const a = await alice.t.mutation(api.rooms.create, { words: 0 });
    const b = await bob.t.mutation(api.rooms.create, { words: 0 });
    // The mutation takes no room argument at all: extra args are rejected.
    await expect(
      bob.t.mutation(api.rooms.sendMessage, { ...text("sızma"), roomId: a.roomId } as never),
    ).rejects.toThrow();
    await bob.t.mutation(api.rooms.sendMessage, text("kendi odam"));
    const rows = await t.run((ctx) => ctx.db.query("roomMessages").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ roomId: b.roomId, userId: bob.userId });
    expect(await alice.t.query(api.rooms.messages, {})).toEqual([]);
  });

  test("a writer who has left can no longer speak or read", async () => {
    const { alice, bob } = await people();
    const { code } = await alice.t.mutation(api.rooms.create, { words: 0 });
    await bob.t.mutation(api.rooms.join, { code, words: 0 });
    await bob.t.mutation(api.rooms.sendMessage, text("hoşça kalın"));
    await bob.t.mutation(api.rooms.leave, {});
    await expect(bob.t.mutation(api.rooms.sendMessage, text("geri döndüm"))).rejects.toThrow();
    expect(await bob.t.query(api.rooms.messages, {})).toEqual([]);
    // What he said while he was there stays for the others, no longer his own.
    const left = await alice.t.query(api.rooms.messages, {});
    expect(left.map((m) => [m.body, m.isMe])).toEqual([["hoşça kalın", false]]);
  });

  test("moving to another room swaps the chat the writer hears; the old room keeps its words for those who stay", async () => {
    const { t, alice, bob, carol } = await people();
    const first = await alice.t.mutation(api.rooms.create, { words: 0 });
    await bob.t.mutation(api.rooms.join, { code: first.code, words: 0 });
    await bob.t.mutation(api.rooms.sendMessage, text("eski oda"));

    await carol.t.mutation(api.rooms.create, { words: 0 }).then(async ({ code }) => {
      await carol.t.mutation(api.rooms.sendMessage, text("yeni oda"));
      await bob.t.mutation(api.rooms.join, { code, words: 0 });
    });
    expect((await bob.t.query(api.rooms.messages, {})).map((m) => m.body)).toEqual(["yeni oda"]);
    expect((await alice.t.query(api.rooms.messages, {})).map((m) => m.body)).toEqual(["eski oda"]);
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toHaveLength(2);
  });

  test("a writer alone in a room who starts another takes the first room and its chat with them", async () => {
    const { t, alice } = await people();
    const first = await alice.t.mutation(api.rooms.create, { words: 0 });
    await alice.t.mutation(api.rooms.sendMessage, text("yalnızım"));
    await alice.t.mutation(api.rooms.create, { words: 0 });
    expect(await t.run((ctx) => ctx.db.get(first.roomId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toEqual([]);
    expect(await alice.t.query(api.rooms.messages, {})).toEqual([]);
  });
});

describe("ordering and shape", () => {
  test("messages come back oldest first by time, whoever sent them, and say whose they are", async () => {
    const { t, alice, bob } = await people();
    const { code, roomId } = await alice.t.mutation(api.rooms.create, { words: 0 });
    await bob.t.mutation(api.rooms.join, { code, words: 0 });
    // Inserted out of order on purpose: the time, not the insertion, decides.
    await t.run(async (ctx) => {
      await ctx.db.insert("roomMessages", { roomId, userId: alice.userId, kind: "text", body: "üç", createdAt: 3000 });
      await ctx.db.insert("roomMessages", { roomId, userId: bob.userId, kind: "text", body: "bir", createdAt: 1000 });
      await ctx.db.insert("roomMessages", { roomId, userId: alice.userId, kind: "emoji", body: "🔥", createdAt: 2000 });
    });

    const seen = await bob.t.query(api.rooms.messages, {});
    expect(seen.map((m) => [m.body, m.isMe, m.createdAt])).toEqual([
      ["bir", true, 1000],
      ["🔥", false, 2000],
      ["üç", false, 3000],
    ]);
    // Unnamed writers show as null, never as an id.
    expect(seen.every((m) => m.username === null)).toBe(true);
  });

  test("a message sent now is newer than what was said before it", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(50_000_000);
    const { alice, bob } = await people();
    const { code } = await alice.t.mutation(api.rooms.create, { words: 0 });
    await bob.t.mutation(api.rooms.join, { code, words: 0 });
    await alice.t.mutation(api.rooms.sendMessage, text("önce"));
    vi.setSystemTime(50_002_000);
    await bob.t.mutation(api.rooms.sendMessage, text("sonra"));
    const seen = await alice.t.query(api.rooms.messages, {});
    expect(seen.map((m) => m.body)).toEqual(["önce", "sonra"]);
    expect(seen[1].createdAt).toBeGreaterThan(seen[0].createdAt);
  });

  test("the stored body is trimmed, and the room's own words never leak into mine()", async () => {
    const { alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    await alice.t.mutation(api.rooms.sendMessage, text("   boşluklu   "));
    expect((await alice.t.query(api.rooms.messages, {}))[0].body).toBe("boşluklu");
    const room = await alice.t.query(api.rooms.mine, {});
    expect(JSON.stringify(room)).not.toContain("boşluklu");
  });
});

describe("limits", () => {
  test("rejected messages do not spend the minute's allowance", async () => {
    const { alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    for (let i = 0; i < 25; i++) {
      await expect(alice.t.mutation(api.rooms.sendMessage, text("   "))).rejects.toThrow();
    }
    for (let i = 0; i < 20; i++) await alice.t.mutation(api.rooms.sendMessage, text(`m${i}`));
    await expect(alice.t.mutation(api.rooms.sendMessage, text("yirmi bir"))).rejects.toThrow();
    expect(await alice.t.query(api.rooms.messages, {})).toHaveLength(20);
  });

  test("the allowance follows the writer, not the room: switching rooms does not refill it", async () => {
    const { alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    for (let i = 0; i < 20; i++) await alice.t.mutation(api.rooms.sendMessage, text(`m${i}`));
    await alice.t.mutation(api.rooms.create, { words: 0 });
    await expect(alice.t.mutation(api.rooms.sendMessage, text("yeni odada"))).rejects.toThrow();
  });

  test("the allowance refills with time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000_000);
    const { alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    for (let i = 0; i < 20; i++) await alice.t.mutation(api.rooms.sendMessage, text(`m${i}`));
    await expect(alice.t.mutation(api.rooms.sendMessage, text("fazla"))).rejects.toThrow();
    vi.setSystemTime(10_000_000 + 60_000);
    await alice.t.mutation(api.rooms.sendMessage, text("yine olur"));
  });

  test("the length cap is on characters, not bytes: 300 emoji pass, 301 don't, and nothing is stored on failure", async () => {
    const { t, alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    await expect(alice.t.mutation(api.rooms.sendMessage, text("😀".repeat(301)))).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toEqual([]);
    await alice.t.mutation(api.rooms.sendMessage, text("😀".repeat(300)));
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toHaveLength(1);
  });

  test("a message of kind emoji is stored as given and is trimmed before it is checked", async () => {
    const { alice } = await people();
    await alice.t.mutation(api.rooms.create, { words: 0 });
    await alice.t.mutation(api.rooms.sendMessage, { kind: "emoji", body: " 🔥 " });
    expect((await alice.t.query(api.rooms.messages, {}))[0]).toMatchObject({ kind: "emoji", body: "🔥" });
  });
});

describe("retention", () => {
  async function room() {
    const ctxs = await people();
    const { code, roomId } = await ctxs.alice.t.mutation(api.rooms.create, { words: 0 });
    await ctxs.bob.t.mutation(api.rooms.join, { code, words: 0 });
    return { ...ctxs, roomId };
  }
  const fill = (t: Awaited<ReturnType<typeof people>>["t"], roomId: Id<"writingRooms">, userId: Id<"users">, count: number) =>
    t.run(async (ctx) => {
      for (let i = 0; i < count; i++) {
        await ctx.db.insert("roomMessages", { roomId, userId, kind: "text", body: `s${i}`, createdAt: i + 1 });
      }
    });

  test("up to 100 messages are kept without deleting anything", async () => {
    const { t, alice, roomId } = await room();
    await fill(t, roomId, alice.userId, 99);
    await alice.t.mutation(api.rooms.sendMessage, text("yüzüncü"));
    const rows = await t.run((ctx) => ctx.db.query("roomMessages").collect());
    expect(rows).toHaveLength(100);
    expect(rows.map((r) => r.body)).toContain("s0");
  });

  test("overflow drops only the oldest message of this room, never another room's", async () => {
    const { t, alice, bob, carol, roomId } = await room();
    const other = await carol.t.mutation(api.rooms.create, { words: 0 });
    // Carol's room holds very old messages: they must survive alice's overflow.
    await t.run(async (ctx) => {
      await ctx.db.insert("roomMessages", { roomId: other.roomId, userId: carol.userId, kind: "text", body: "kadim", createdAt: 0 });
    });
    await fill(t, roomId, bob.userId, 100);
    await alice.t.mutation(api.rooms.sendMessage, text("taşan"));

    const rows = await t.run((ctx) => ctx.db.query("roomMessages").collect());
    const inRoom = rows.filter((r) => r.roomId === roomId);
    expect(inRoom).toHaveLength(100);
    expect(inRoom.map((r) => r.body)).not.toContain("s0");
    expect(inRoom.map((r) => r.body)).toContain("s1");
    expect(rows.filter((r) => r.roomId === other.roomId).map((r) => r.body)).toEqual(["kadim"]);
  });

  test("the panel shows the newest 50 in order, not the oldest", async () => {
    const { t, alice, bob, roomId } = await room();
    await fill(t, roomId, bob.userId, 60);
    const shown = await alice.t.query(api.rooms.messages, {});
    expect(shown).toHaveLength(50);
    expect(shown[0].body).toBe("s10");
    expect(shown[49].body).toBe("s59");
    expect(shown.every((m) => !m.isMe)).toBe(true);
  });

  test("when the last member leaves, only that room's chat goes", async () => {
    const { t, alice, bob, carol, roomId } = await room();
    const other = await carol.t.mutation(api.rooms.create, { words: 0 });
    await carol.t.mutation(api.rooms.sendMessage, text("benim odam"));
    await alice.t.mutation(api.rooms.sendMessage, text("a"));
    await alice.t.mutation(api.rooms.leave, {});
    await bob.t.mutation(api.rooms.leave, {});
    expect(await t.run((ctx) => ctx.db.get(roomId))).toBeNull();
    const rows = await t.run((ctx) => ctx.db.query("roomMessages").collect());
    expect(rows.map((r) => [r.roomId, r.body])).toEqual([[other.roomId, "benim odam"]]);
  });
});
