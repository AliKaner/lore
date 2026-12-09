/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function setup() {
  const { t, authApi } = setupTest(modules);
  const writer = await signInAsNewUser(t, authApi);
  const other = await signInAsNewUser(t, authApi);
  const admin = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));
  const threadOf = async (who: { userId: string }) =>
    (await t.run((ctx) => ctx.db.query("supportThreads").collect())).find((thread) => thread.userId === who.userId)!;
  const messages = () => t.run((ctx) => ctx.db.query("supportMessages").collect());
  return { t, writer, other, admin, threadOf, messages };
}

describe("who sees which conversation", () => {
  test("signed-out visitors see nothing and cannot touch anything", async () => {
    const { t, writer, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "gizli" });
    const thread = await threadOf(writer);

    expect(await t.query(api.support.mine, {})).toBeNull();
    expect(await t.query(api.support.unreadCount, {})).toBe(0);
    expect(await t.query(api.support.amAdmin, {})).toBe(false);
    await expect(t.mutation(api.support.markRead, {})).rejects.toThrow();
    await expect(t.query(api.support.adminInbox, {})).rejects.toThrow();
    await expect(t.query(api.support.adminThread, { threadId: thread._id })).rejects.toThrow();
    await expect(t.mutation(api.support.adminReply, { threadId: thread._id, body: "x" })).rejects.toThrow();
    await expect(t.mutation(api.support.setStatus, { threadId: thread._id, status: "closed" })).rejects.toThrow();
    // Nothing changed.
    expect((await admin.t.query(api.support.adminThread, { threadId: thread._id }))?.messages).toHaveLength(1);
  });

  test("each writer has one thread of their own; others' messages and counters never show up in it", async () => {
    const { writer, other, admin, threadOf, messages } = await setup();
    await writer.t.mutation(api.support.send, { body: "yazar-bir" });
    await other.t.mutation(api.support.send, { body: "diğer-bir" });
    await writer.t.mutation(api.support.send, { body: "yazar-iki" });

    expect((await writer.t.query(api.support.mine, {}))?.messages.map((m) => m.body)).toEqual(["yazar-bir", "yazar-iki"]);
    expect((await other.t.query(api.support.mine, {}))?.messages.map((m) => m.body)).toEqual(["diğer-bir"]);
    expect(await writer.t.query(api.support.unreadCount, {})).toBe(0);
    expect((await admin.t.query(api.support.adminInbox, {})).threads).toHaveLength(2);

    // The admin's answer reaches only the thread it was written in.
    await admin.t.mutation(api.support.adminReply, { threadId: (await threadOf(writer))._id, body: "yanıt" });
    expect(await writer.t.query(api.support.unreadCount, {})).toBe(1);
    expect(await other.t.query(api.support.unreadCount, {})).toBe(0);
    expect((await other.t.query(api.support.mine, {}))?.messages.map((m) => m.fromAdmin)).toEqual([false]);
    const otherThread = await threadOf(other);
    expect((await messages()).filter((m) => m.threadId === otherThread._id)).toHaveLength(1);

    // A reader's own markRead only clears their own counter.
    await other.t.mutation(api.support.markRead, {});
    expect(await writer.t.query(api.support.unreadCount, {})).toBe(1);
  });

  test("a message as the writer sees it does not carry who wrote it", async () => {
    const { writer, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "merhaba" });
    await admin.t.mutation(api.support.adminReply, { threadId: (await threadOf(writer))._id, body: "selam" });
    const mine = await writer.t.query(api.support.mine, {});
    for (const message of mine!.messages) expect(message).not.toHaveProperty("authorId");
    expect(mine!.messages.map((m) => m.fromAdmin)).toEqual([false, true]);
  });

  test("an admin who is deleted or has the flag removed loses the inbox at once", async () => {
    const { t, writer, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "merhaba" });
    const threadId = (await threadOf(writer))._id;
    await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: false }));
    await expect(admin.t.query(api.support.adminInbox, {})).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true, deletedAt: Date.now() }));
    await expect(admin.t.mutation(api.support.adminReply, { threadId, body: "x" })).rejects.toThrow();
    expect(await admin.t.query(api.support.amAdmin, {})).toBe(false);
  });
});

describe("sending", () => {
  test("a refused message — empty, too long, unanswered, rate limited — stores nothing and moves no counter", async () => {
    const { writer, other, threadOf, messages } = await setup();
    await expect(writer.t.mutation(api.support.send, { body: "" })).rejects.toThrow();
    await expect(writer.t.mutation(api.support.send, { body: "a".repeat(4001) })).rejects.toThrow();
    expect(await messages()).toEqual([]);

    for (const body of ["1", "2", "3"]) await writer.t.mutation(api.support.send, { body });
    await expect(writer.t.mutation(api.support.send, { body: "4" })).rejects.toThrow();
    expect(await messages()).toHaveLength(3);
    expect((await threadOf(writer)).unreadForAdmin).toBe(3);
    // Another writer is not held up by it.
    await other.t.mutation(api.support.send, { body: "merhaba" });
  });

  test("an answer lifts the wait for three more messages, not unlimited ones", async () => {
    const { writer, admin, threadOf } = await setup();
    for (const body of ["1", "2", "3"]) await writer.t.mutation(api.support.send, { body });
    await admin.t.mutation(api.support.adminReply, { threadId: (await threadOf(writer))._id, body: "yanıt" });
    for (const body of ["4", "5", "6"]) await writer.t.mutation(api.support.send, { body });
    await expect(writer.t.mutation(api.support.send, { body: "7" })).rejects.toThrow();
  });

  test("supportSend is limited to 8 messages in a burst even when the team keeps answering; the allowance refills", async () => {
    const { writer, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "0" });
    const threadId = (await threadOf(writer))._id;
    for (let i = 1; i < 8; i++) {
      await admin.t.mutation(api.support.adminReply, { threadId, body: `yanıt ${i}` });
      await writer.t.mutation(api.support.send, { body: String(i) });
    }
    await admin.t.mutation(api.support.adminReply, { threadId, body: "yanıt" });
    await expect(writer.t.mutation(api.support.send, { body: "8" })).rejects.toThrow();
    // A refused, invalid message does not burn the allowance either way.
    await expect(writer.t.mutation(api.support.send, { body: "  " })).rejects.toThrow();

    // 20 an hour: three minutes later there is room again.
    vi.setSystemTime(Date.now() + 3 * 60_000 + 1000);
    await writer.t.mutation(api.support.send, { body: "8" });
  });

  test("the preview is cut at 140 characters with an ellipsis, on both sides", async () => {
    const { writer, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "a".repeat(140) });
    expect((await threadOf(writer)).lastMessagePreview).toBe("a".repeat(140));
    await writer.t.mutation(api.support.send, { body: "b".repeat(141) });
    expect((await threadOf(writer)).lastMessagePreview).toBe(`${"b".repeat(139)}…`);
    await admin.t.mutation(api.support.adminReply, { threadId: (await threadOf(writer))._id, body: "c".repeat(500) });
    expect((await threadOf(writer)).lastMessagePreview).toBe(`${"c".repeat(139)}…`);
  });

  test("only the newest 200 messages are shown, oldest first", async () => {
    const { t, writer, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "m0" });
    const threadId = (await threadOf(writer))._id;
    await t.run(async (ctx) => {
      for (let i = 1; i < 205; i++) {
        await ctx.db.insert("supportMessages", { threadId, authorId: writer.userId, fromAdmin: i % 2 === 0, body: `m${i}`, createdAt: i });
      }
    });
    const shown = (await writer.t.query(api.support.mine, {}))!.messages.map((m) => m.body);
    expect(shown).toHaveLength(200);
    expect(shown[0]).toBe("m5");
    expect(shown[199]).toBe("m204");
  });
});

describe("the team's answers", () => {
  test("an answer rings for the writer, clears the team's unread, and is refused when empty, too long or for no thread", async () => {
    const { t, writer, admin, threadOf, messages } = await setup();
    await writer.t.mutation(api.support.send, { body: "bir" });
    await writer.t.mutation(api.support.send, { body: "iki" });
    const threadId = (await threadOf(writer))._id;

    await expect(admin.t.mutation(api.support.adminReply, { threadId, body: "  " })).rejects.toThrow();
    await expect(admin.t.mutation(api.support.adminReply, { threadId, body: "a".repeat(4001) })).rejects.toThrow();
    expect(await messages()).toHaveLength(2);

    await admin.t.mutation(api.support.adminReply, { threadId, body: "  merhaba  " });
    expect((await messages()).at(-1)).toMatchObject({ body: "merhaba", fromAdmin: true, authorId: admin.userId });
    expect(await threadOf(writer)).toMatchObject({ unreadForAdmin: 0, unreadForUser: 1 });
    expect((await writer.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["support"]);

    await t.run((ctx) => ctx.db.delete(threadId));
    await expect(admin.t.mutation(api.support.adminReply, { threadId, body: "x" })).rejects.toThrow();
    await expect(admin.t.mutation(api.support.adminMarkRead, { threadId })).rejects.toThrow();
    await expect(admin.t.mutation(api.support.setStatus, { threadId, status: "closed" })).rejects.toThrow();
    expect(await admin.t.query(api.support.adminThread, { threadId })).toBeNull();
  });

  test("the inbox separates open from closed and the totals count only what is shown", async () => {
    const { writer, other, admin, threadOf } = await setup();
    await writer.t.mutation(api.support.send, { body: "a" });
    await writer.t.mutation(api.support.send, { body: "b" });
    await other.t.mutation(api.support.send, { body: "c" });
    await admin.t.mutation(api.support.setStatus, { threadId: (await threadOf(writer))._id, status: "closed" });

    const open = await admin.t.query(api.support.adminInbox, {});
    expect(open.threads.map((row) => row.preview)).toEqual(["c"]);
    expect(open.unreadTotal).toBe(1);
    const closed = await admin.t.query(api.support.adminInbox, { status: "closed" });
    expect(closed.threads.map((row) => row.preview)).toEqual(["b"]);
    expect(closed.unreadTotal).toBe(2);
  });
});
