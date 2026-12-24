/// <reference types="vite/client" />
import { afterEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { IDLE_ROOM_MS } from "./rooms";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

afterEach(() => {
  vi.useRealTimers();
});

describe("rooms.sweepIdle", () => {
  async function seated() {
    vi.useFakeTimers();
    const { t, authApi } = setupTest(modules);
    const writer = await signInAsNewUser(t, authApi);
    await writer.t.mutation(api.rooms.create, { words: 10, visibility: "public" });
    return { t, writer };
  }

  test("a table with no new words for a day is closed, even with the editor open", async () => {
    const { t, writer } = await seated();
    vi.advanceTimersByTime(IDLE_ROOM_MS + 1000);
    await writer.t.run(async () => {});
    await t.mutation(internal.rooms.sweepIdle, {});
    expect(await t.run((ctx) => ctx.db.query("writingRooms").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("roomMembers").collect())).toEqual([]);
  });

  test("a table someone wrote at today stays", async () => {
    const { t } = await seated();
    vi.advanceTimersByTime(IDLE_ROOM_MS - 60_000);
    await t.run(async (ctx) => {
      const [member] = await ctx.db.query("roomMembers").collect();
      await ctx.db.patch(member._id, { wroteAt: Date.now() });
    });
    vi.advanceTimersByTime(120_000);
    await t.mutation(internal.rooms.sweepIdle, {});
    expect(await t.run((ctx) => ctx.db.query("writingRooms").collect())).toHaveLength(1);
  });
});
