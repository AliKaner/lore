/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const writer = await signInAsNewUser(t, authApi);
  const other = await signInAsNewUser(t, authApi);
  const admin = await signInAsNewUser(t, authApi);
  await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));
  return { t, writer, other, admin };
}

describe("support: writer side", () => {
  test("the first message creates the thread and rings for the team", async () => {
    const { writer, admin } = await setup();
    expect(await writer.t.query(api.support.mine, {})).toMatchObject({ thread: null, messages: [] });
    await writer.t.mutation(api.support.send, { body: "  Merhaba!  " });

    const mine = await writer.t.query(api.support.mine, {});
    expect(mine?.thread).toMatchObject({ status: "open", unreadForAdmin: 1, unreadForUser: 0 });
    expect(mine?.messages.map((m) => [m.body, m.fromAdmin])).toEqual([["Merhaba!", false]]);

    const inbox = await admin.t.query(api.support.adminInbox, {});
    expect(inbox.unreadTotal).toBe(1);
    expect(inbox.threads[0]).toMatchObject({ preview: "Merhaba!", unreadForAdmin: 1, hasPlus: false });
  });

  test("empty and oversized messages are refused", async () => {
    const { writer } = await setup();
    await expect(writer.t.mutation(api.support.send, { body: "   " })).rejects.toThrow("Bir mesaj yaz.");
    await expect(writer.t.mutation(api.support.send, { body: "a".repeat(4001) })).rejects.toThrow("en fazla 4000");
    await writer.t.mutation(api.support.send, { body: "a".repeat(4000) });
  });

  test("a writer sees only their own thread", async () => {
    const { writer, other } = await setup();
    await writer.t.mutation(api.support.send, { body: "Sır" });
    expect(await other.t.query(api.support.mine, {})).toMatchObject({ thread: null, messages: [] });
    expect(await other.t.query(api.support.unreadCount, {})).toBe(0);
  });

  test("signed-out visitors cannot send", async () => {
    const { t } = await setup();
    await expect(t.mutation(api.support.send, { body: "x" })).rejects.toThrow();
    expect(await t.query(api.support.mine, {})).toBeNull();
  });

  test("the third unanswered message is the last; an answer lifts the limit", async () => {
    const { writer, admin } = await setup();
    for (const body of ["bir", "iki", "üç"]) await writer.t.mutation(api.support.send, { body });
    await expect(writer.t.mutation(api.support.send, { body: "dört" })).rejects.toThrow("henüz yanıtlanmadı");

    const threadId = (await admin.t.query(api.support.adminInbox, {})).threads[0].threadId;
    await admin.t.mutation(api.support.adminReply, { threadId, body: "Selam" });
    await writer.t.mutation(api.support.send, { body: "dört" });
  });
});

describe("support: unread counters", () => {
  test("move on both sides and clear when read", async () => {
    const { writer, admin } = await setup();
    await writer.t.mutation(api.support.send, { body: "bir" });
    await writer.t.mutation(api.support.send, { body: "iki" });
    const { threads } = await admin.t.query(api.support.adminInbox, {});
    const threadId = threads[0].threadId;
    expect(threads[0].unreadForAdmin).toBe(2);

    await admin.t.mutation(api.support.adminMarkRead, { threadId });
    expect((await admin.t.query(api.support.adminInbox, {})).unreadTotal).toBe(0);

    await admin.t.mutation(api.support.adminReply, { threadId, body: "Yanıt" });
    expect(await writer.t.query(api.support.unreadCount, {})).toBe(1);
    const afterReply = await admin.t.query(api.support.adminThread, { threadId });
    expect(afterReply?.thread).toMatchObject({ unreadForAdmin: 0, unreadForUser: 1 });
    expect(afterReply?.messages.map((m) => m.fromAdmin)).toEqual([false, false, true]);

    await writer.t.mutation(api.support.markRead, {});
    expect(await writer.t.query(api.support.unreadCount, {})).toBe(0);

    await writer.t.mutation(api.support.send, { body: "teşekkürler" });
    expect((await admin.t.query(api.support.adminInbox, {})).unreadTotal).toBe(1);
  });
});

describe("support: admin side", () => {
  test("non-admins cannot call any admin function", async () => {
    const { writer, other, admin } = await setup();
    await writer.t.mutation(api.support.send, { body: "özel" });
    const threadId = (await admin.t.query(api.support.adminInbox, {})).threads[0].threadId;

    for (const who of [writer, other]) {
      await expect(who.t.query(api.support.adminInbox, {})).rejects.toThrow("yalnızca yöneticiler");
      await expect(who.t.query(api.support.adminThread, { threadId })).rejects.toThrow("yalnızca yöneticiler");
      await expect(who.t.mutation(api.support.adminReply, { threadId, body: "x" })).rejects.toThrow("yalnızca yöneticiler");
      await expect(who.t.mutation(api.support.adminMarkRead, { threadId })).rejects.toThrow("yalnızca yöneticiler");
      await expect(who.t.mutation(api.support.setStatus, { threadId, status: "closed" })).rejects.toThrow("yalnızca yöneticiler");
      expect(await who.t.query(api.support.amAdmin, {})).toBe(false);
    }
    expect(await admin.t.query(api.support.amAdmin, {})).toBe(true);
  });

  test("closing hides the thread from the open inbox; a new message reopens it", async () => {
    const { writer, admin } = await setup();
    await writer.t.mutation(api.support.send, { body: "merhaba" });
    const threadId = (await admin.t.query(api.support.adminInbox, {})).threads[0].threadId;

    await admin.t.mutation(api.support.setStatus, { threadId, status: "closed" });
    expect((await admin.t.query(api.support.adminInbox, {})).threads).toHaveLength(0);
    expect((await admin.t.query(api.support.adminInbox, { status: "closed" })).threads).toHaveLength(1);
    expect((await writer.t.query(api.support.mine, {}))?.thread?.status).toBe("closed");

    await writer.t.mutation(api.support.send, { body: "bir şey daha" });
    expect((await writer.t.query(api.support.mine, {}))?.thread?.status).toBe("open");
    expect((await admin.t.query(api.support.adminInbox, {})).threads).toHaveLength(1);

    await admin.t.mutation(api.support.setStatus, { threadId, status: "closed" });
    await admin.t.mutation(api.support.setStatus, { threadId, status: "open" });
    expect((await admin.t.query(api.support.adminInbox, {})).threads).toHaveLength(1);
  });

  test("the inbox shows Plus members and lists the newest conversation first", async () => {
    const { t, writer, other, admin } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("memberships", { userId: other.userId, status: "granted", provider: "admin", createdAt: Date.now(), updatedAt: Date.now() }),
    );
    await writer.t.mutation(api.support.send, { body: "önce" });
    await other.t.mutation(api.support.send, { body: "sonra" });
    const { threads } = await admin.t.query(api.support.adminInbox, {});
    expect(threads.map((row) => [row.preview, row.hasPlus])).toEqual([["sonra", true], ["önce", false]]);
  });
});
