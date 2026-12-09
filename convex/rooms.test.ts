/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { ROOM_EMOJI } from "./roomChat";

const modules = import.meta.glob("./**/*.ts");

async function people() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const friend = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  return { t, owner, friend, stranger };
}

describe("writing rooms", () => {
  test("a private room needs the code; a password on it also gates joining by code", async () => {
    const { owner, friend, stranger } = await people();
    const { code } = await owner.t.mutation(api.rooms.create, { words: 0, password: "açık sesam" });
    expect((await stranger.t.mutation(api.rooms.join, { code, words: 0 })).error).toBe("Oda şifresi yanlış.");
    expect((await stranger.t.mutation(api.rooms.join, { code, words: 0, password: "yanlış" })).error).toBe("Oda şifresi yanlış.");
    expect(await stranger.t.query(api.rooms.mine, {})).toBeNull();
    await friend.t.mutation(api.rooms.join, { code, words: 0, password: "açık sesam" });
    const mine = await owner.t.query(api.rooms.mine, {});
    expect(mine?.visibility).toBe("private");
    expect(mine?.hasPassword).toBe(true);
    expect(mine?.members).toHaveLength(2);
  });

  test("a public room is listed and joinable without the code, with the password still enforced", async () => {
    const { owner, friend, stranger } = await people();
    const { roomId } = await owner.t.mutation(api.rooms.create, {
      words: 3,
      visibility: "public",
      password: "masa1",
    });

    const listed = await stranger.t.query(api.rooms.publicRooms, {});
    expect(listed).toHaveLength(1);
    expect(listed[0].roomId).toBe(roomId);
    expect(listed[0].hasPassword).toBe(true);
    expect(listed[0].members).toHaveLength(1);

    expect((await stranger.t.mutation(api.rooms.joinPublic, { roomId, words: 0 })).error).toBe("Oda şifresi yanlış.");
    await friend.t.mutation(api.rooms.joinPublic, { roomId, words: 0, password: "masa1" });
    const mine = await owner.t.query(api.rooms.mine, {});
    expect(mine?.visibility).toBe("public");
    expect(mine?.members).toHaveLength(2);
  });

  test("a public room with no password is open to anyone, and a private room can't be joined by id", async () => {
    const { owner, friend, stranger } = await people();
    const { roomId: publicRoomId } = await owner.t.mutation(api.rooms.create, {
      words: 0,
      visibility: "public",
    });
    await friend.t.mutation(api.rooms.joinPublic, { roomId: publicRoomId, words: 0 });
    expect((await owner.t.query(api.rooms.mine, {}))?.members).toHaveLength(2);

    const { roomId: privateRoomId } = await stranger.t.mutation(api.rooms.create, { words: 0 });
    await expect(
      friend.t.mutation(api.rooms.joinPublic, { roomId: privateRoomId, words: 0 }),
    ).rejects.toThrow();
  });

  test("a full room is skipped by the public list once 5 are seated", async () => {
    const { t, authApi } = setupTest(modules);
    const owner = await signInAsNewUser(t, authApi);
    const { roomId } = await owner.t.mutation(api.rooms.create, { words: 0, visibility: "public" });
    for (let i = 0; i < 4; i++) {
      const extra = await signInAsNewUser(t, authApi);
      await extra.t.mutation(api.rooms.joinPublic, { roomId, words: 0 });
    }
    const overflow = await signInAsNewUser(t, authApi);
    await expect(overflow.t.mutation(api.rooms.joinPublic, { roomId, words: 0 })).rejects.toThrow();
  });

  test("joining a random public table skips password-protected and full rooms, landing in the open one", async () => {
    const { t, authApi } = setupTest(modules);
    const locked = await signInAsNewUser(t, authApi);
    await locked.t.mutation(api.rooms.create, { words: 0, visibility: "public", password: "gizli" });
    const hostOfFull = await signInAsNewUser(t, authApi);
    const { roomId: fullRoomId } = await hostOfFull.t.mutation(api.rooms.create, { words: 0, visibility: "public" });
    for (let i = 0; i < 4; i++) {
      const extra = await signInAsNewUser(t, authApi);
      await extra.t.mutation(api.rooms.joinPublic, { roomId: fullRoomId, words: 0 });
    }
    const hostOfOpen = await signInAsNewUser(t, authApi);
    const { roomId: openRoomId } = await hostOfOpen.t.mutation(api.rooms.create, { words: 0, visibility: "public" });

    const seeker = await signInAsNewUser(t, authApi);
    const { roomId } = await seeker.t.mutation(api.rooms.joinRandomPublic, { words: 0 });
    expect(roomId).toBe(openRoomId);
  });

  test("joining a random public table opens a fresh one when nothing is available", async () => {
    const { t, authApi } = setupTest(modules);
    const seeker = await signInAsNewUser(t, authApi);
    const { roomId } = await seeker.t.mutation(api.rooms.joinRandomPublic, { words: 0 });
    const mine = await seeker.t.query(api.rooms.mine, {});
    expect(mine?.visibility).toBe("public");
    expect(mine?.hasPassword).toBe(false);
    expect(roomId).toBeTruthy();
  });
});

describe("room passwords", () => {
  async function sha256(text: string) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  test("wrong guesses are counted: after a few the writer is held back, even with the right password", async () => {
    const { t, owner, friend, stranger } = await people();
    const { code, roomId } = await owner.t.mutation(api.rooms.create, { words: 0, password: "açık sesam" });
    const stored = await t.run((ctx) => ctx.db.get(roomId));
    // Salted, and not the bare SHA-256 of the password.
    expect(stored?.passwordSalt).toBeTypeOf("string");
    expect(stored?.passwordHash).not.toBe(await sha256("açık sesam"));

    for (let i = 0; i < 5; i++) {
      expect(await stranger.t.mutation(api.rooms.join, { code, words: 0, password: `yanlış${i}` })).toEqual({ error: "Oda şifresi yanlış." });
    }
    const held = await stranger.t.mutation(api.rooms.join, { code, words: 0, password: "açık sesam" });
    expect(held.error).toContain("Çok fazla yanlış deneme");
    expect(await stranger.t.query(api.rooms.mine, {})).toBeNull();

    // The limit is theirs alone, and per room.
    expect((await friend.t.mutation(api.rooms.join, { code, words: 0, password: "açık sesam" })).error).toBeNull();
    expect((await owner.t.query(api.rooms.mine, {}))?.members).toHaveLength(2);
  });

  test("a room made before salting still opens with its password and is upgraded", async () => {
    const { t, owner, friend, stranger } = await people();
    const { code, roomId } = await owner.t.mutation(api.rooms.create, { words: 0 });
    // As rooms were stored before salting: a bare SHA-256, no salt.
    await t.run(async (ctx) => ctx.db.patch(roomId, { passwordHash: await sha256("eski şifre") }));

    expect((await stranger.t.mutation(api.rooms.join, { code, words: 0, password: "yanlış" })).error).toBe("Oda şifresi yanlış.");
    expect((await friend.t.mutation(api.rooms.join, { code, words: 0, password: "eski şifre" })).error).toBeNull();
    const upgraded = await t.run((ctx) => ctx.db.get(roomId));
    expect(upgraded?.passwordSalt).toBeTypeOf("string");
    expect(upgraded?.passwordHash).not.toBe(await sha256("eski şifre"));

    // The upgraded hash verifies too.
    expect((await stranger.t.mutation(api.rooms.join, { code, words: 0, password: "eski şifre" })).error).toBeNull();
  });

  test("room codes use the readable alphabet", async () => {
    const { owner } = await people();
    const { code } = await owner.t.mutation(api.rooms.create, { words: 0 });
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
  });
});

describe("room chat", () => {
  async function seated() {
    const { t, owner, friend, stranger } = await people();
    const { code, roomId } = await owner.t.mutation(api.rooms.create, { words: 0 });
    await friend.t.mutation(api.rooms.join, { code, words: 0 });
    return { t, owner, friend, stranger, roomId };
  }

  test("members see each other's text and emoji, and which are the reader's own", async () => {
    const { owner, friend } = await seated();
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "  merhaba 👋  " });
    await friend.t.mutation(api.rooms.sendMessage, { kind: "emoji", body: "🔥" });

    const seen = await friend.t.query(api.rooms.messages, {});
    expect(seen.map((m) => [m.kind, m.body, m.isMe])).toEqual([
      ["text", "merhaba 👋", false],
      ["emoji", "🔥", true],
    ]);
    expect((await owner.t.query(api.rooms.messages, {})).map((m) => m.isMe)).toEqual([true, false]);
  });

  test("only members can send, and non-members read nothing", async () => {
    const { owner, stranger } = await seated();
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "gizli" });
    await expect(stranger.t.mutation(api.rooms.sendMessage, { kind: "text", body: "selam" })).rejects.toThrow("Bir odada değilsin.");
    expect(await stranger.t.query(api.rooms.messages, {})).toEqual([]);

    // Someone in a different room doesn't see it either.
    await stranger.t.mutation(api.rooms.create, { words: 0 });
    expect(await stranger.t.query(api.rooms.messages, {})).toEqual([]);
  });

  test("signed-out readers get nothing", async () => {
    const { t } = await seated();
    expect(await t.query(api.rooms.messages, {})).toEqual([]);
  });

  test("text is trimmed, non-empty and at most 300 characters (an emoji counts as one)", async () => {
    const { owner } = await seated();
    await expect(owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "   " })).rejects.toThrow("Mesaj boş olamaz.");
    await expect(owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "a".repeat(301) })).rejects.toThrow("Mesaj en fazla 300 karakter olabilir.");
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "😀".repeat(300) });
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: ` ${"a".repeat(300)} ` });
    const kept = await owner.t.query(api.rooms.messages, {});
    expect(kept).toHaveLength(2);
    expect(kept[1].body).toBe("a".repeat(300));
  });

  test("a message of kind emoji must be one of the fixed emoji", async () => {
    const { owner } = await seated();
    for (const body of ["💩", "👍👍", "merhaba", ""]) {
      await expect(owner.t.mutation(api.rooms.sendMessage, { kind: "emoji", body })).rejects.toThrow("Bu emoji gönderilemez.");
    }
    for (const body of ROOM_EMOJI) await owner.t.mutation(api.rooms.sendMessage, { kind: "emoji", body });
    expect(await owner.t.query(api.rooms.messages, {})).toHaveLength(ROOM_EMOJI.length);
  });

  test("a writer is limited to 20 messages a minute", async () => {
    const { owner, friend } = await seated();
    for (let i = 0; i < 20; i++) await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: `m${i}` });
    await expect(owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "bir fazla" })).rejects.toThrow("Çok hızlı gidiyorsun");
    // The limit is theirs alone.
    await friend.t.mutation(api.rooms.sendMessage, { kind: "text", body: "ben de" });
  });

  test("a room keeps its newest 100 messages and shows the latest 50", async () => {
    const { t, owner, roomId } = await seated();
    const owned = await t.run(async (ctx) => (await ctx.db.query("roomMembers").first())!.userId);
    await t.run(async (ctx) => {
      for (let i = 0; i < 100; i++) {
        await ctx.db.insert("roomMessages", { roomId, userId: owned, kind: "text", body: `eski ${i}`, createdAt: i + 1 });
      }
    });
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "yeni" });

    const stored = await t.run((ctx) => ctx.db.query("roomMessages").collect());
    expect(stored).toHaveLength(100);
    expect(stored.some((m) => m.body === "eski 0")).toBe(false);
    expect(stored.some((m) => m.body === "eski 1")).toBe(true);

    const shown = await owner.t.query(api.rooms.messages, {});
    expect(shown).toHaveLength(50);
    expect(shown[49].body).toBe("yeni");
    expect(shown[0].body).toBe("eski 51");
  });

  test("the chat goes with the room when the last member leaves", async () => {
    const { t, owner, friend, roomId } = await seated();
    await owner.t.mutation(api.rooms.sendMessage, { kind: "text", body: "bir" });
    await friend.t.mutation(api.rooms.sendMessage, { kind: "emoji", body: "👏" });

    await owner.t.mutation(api.rooms.leave, {});
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toHaveLength(2);
    expect(await owner.t.query(api.rooms.messages, {})).toEqual([]);

    await friend.t.mutation(api.rooms.leave, {});
    expect(await t.run((ctx) => ctx.db.get(roomId))).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("roomMessages").collect())).toEqual([]);
  });
});
