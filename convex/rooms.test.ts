/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function people() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const friend = await signInAsNewUser(t, authApi);
  const stranger = await signInAsNewUser(t, authApi);
  return { owner, friend, stranger };
}

describe("writing rooms", () => {
  test("a private room needs the code; a password on it also gates joining by code", async () => {
    const { owner, friend, stranger } = await people();
    const { code } = await owner.t.mutation(api.rooms.create, { words: 0, password: "açık sesam" });
    await expect(stranger.t.mutation(api.rooms.join, { code, words: 0 })).rejects.toThrow();
    await expect(
      stranger.t.mutation(api.rooms.join, { code, words: 0, password: "yanlış" }),
    ).rejects.toThrow();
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

    await expect(stranger.t.mutation(api.rooms.joinPublic, { roomId, words: 0 })).rejects.toThrow();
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
