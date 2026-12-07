/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

describe("an answer from the team rings the bell", () => {
  test("the writer is told once per reply, and the admin is not told of their own", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: writer } = await signInAsNewUser(t, authApi);
    const { t: admin, userId: adminId } = await signInAsNewUser(t, authApi);
    await t.run((ctx) => ctx.db.patch(adminId, { isAdmin: true }));

    await writer.mutation(api.support.send, { body: "Merhaba" });
    expect(await writer.query(api.notifications.unreadCount, {})).toBe(0);

    const inbox = await admin.query(api.support.adminInbox, {});
    const threadId = inbox.threads[0].threadId;
    await admin.mutation(api.support.adminReply, { threadId, body: "Selam, buradayız." });

    expect(await writer.query(api.notifications.unreadCount, {})).toBe(1);
    const [note] = await writer.query(api.notifications.list, {});
    expect(note.kind).toBe("support");
    expect(await admin.query(api.notifications.unreadCount, {})).toBe(0);
  });
});
