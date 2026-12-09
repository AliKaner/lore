/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api, components } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function world() {
  const { t, authApi } = setupTest(modules);
  const owner = await signInAsNewUser(t, authApi);
  const ada = await signInAsNewUser(t, authApi);
  const fan = await signInAsNewUser(t, authApi);
  await t.run(async (ctx) => {
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: ada.userId, username: "ada" });
    await ctx.runMutation(components.authUsername.public.setUsername, { userId: owner.userId, username: "yazar" });
  });
  const bookId = await owner.t.mutation(api.books.create, { title: "Kuzey", visibility: "public", kind: "story" });
  const rootId = await owner.t.mutation(api.chapters.create, { bookId, title: "Sis", content: "{}", status: "published" });
  await t.finishAllScheduledFunctions(() => {});
  return { t, owner, ada, fan, bookId, rootId };
}

describe("notifications", () => {
  test("a co-writer's chapter reaches the owner once, a comment reaches the writer, and reading marks them", async () => {
    const { t, owner, ada, bookId, rootId } = await world();
    await owner.t.mutation(api.members.add, { bookId, username: "ada" });
    expect((await ada.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["invite"]);
    await ada.t.mutation(api.members.accept, { bookId });
    // Answering the invitation clears its bell entry.
    expect(await ada.t.query(api.notifications.list, {})).toEqual([]);

    const draft = await ada.t.mutation(api.chapters.create, { bookId, parentChapterId: rootId, title: "Liman", content: "{}", status: "draft" });
    // A draft is no news.
    expect(await owner.t.query(api.notifications.unreadCount, {})).toBe(0);
    await ada.t.mutation(api.chapters.update, { chapterId: draft, status: "published" });
    // Back to draft and out again: still told only once.
    await ada.t.mutation(api.chapters.update, { chapterId: draft, status: "draft" });
    await ada.t.mutation(api.chapters.update, { chapterId: draft, status: "published" });
    await t.finishAllScheduledFunctions(() => {});
    const forOwner = await owner.t.query(api.notifications.list, {});
    expect(forOwner.map((n) => [n.kind, n.actorName, n.chapterTitle])).toEqual([["branch", "ada", "Liman"]]);

    await ada.t.mutation(api.social.addComment, { targetType: "chapter", targetId: rootId, content: "güzel" });
    expect(await owner.t.query(api.notifications.unreadCount, {})).toBe(2);
    await owner.t.mutation(api.notifications.markAllRead, {});
    expect(await owner.t.query(api.notifications.unreadCount, {})).toBe(0);
    // Nobody hears of their own doing.
    await owner.t.mutation(api.social.addComment, { targetType: "chapter", targetId: rootId, content: "teşekkürler" });
    expect(await owner.t.query(api.notifications.unreadCount, {})).toBe(0);
  });

  test("followers hear of a new chapter in an open writing, and the feed shows it", async () => {
    const { t, owner, fan, bookId, rootId } = await world();
    await fan.t.mutation(api.follows.toggle, { userId: owner.userId });
    expect((await owner.t.query(api.notifications.list, {})).map((n) => n.kind)).toEqual(["follow"]);
    // Unfollow and follow again while unread: one notification.
    await fan.t.mutation(api.follows.toggle, { userId: owner.userId });
    await fan.t.mutation(api.follows.toggle, { userId: owner.userId });
    expect(await owner.t.query(api.notifications.unreadCount, {})).toBe(1);

    const status = await fan.t.query(api.follows.status, { userId: owner.userId });
    expect(status).toMatchObject({ following: true, followers: 1, isMe: false });
    await expect(owner.t.mutation(api.follows.toggle, { userId: owner.userId })).rejects.toThrow("Kendini takip edemezsin.");

    const next = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: rootId, title: "Liman", content: "{}", status: "published" });
    await t.finishAllScheduledFunctions(() => {});
    const told = await fan.t.query(api.notifications.list, {});
    expect(told.map((n) => [n.kind, n.chapterId])).toEqual([["newChapter", next]]);

    const feed = await fan.t.query(api.follows.feed, {});
    expect(feed?.items.map((i) => i.title)).toEqual(["Liman", "Sis"]);
    expect(feed?.items[0].authorName).toBe("yazar");

    // A private writing's chapters stay out of the feed and tell no one.
    const hidden = await owner.t.mutation(api.books.create, { title: "Gizli", visibility: "private" });
    await owner.t.mutation(api.chapters.create, { bookId: hidden, title: "Sır", content: "{}", status: "published" });
    await t.finishAllScheduledFunctions(() => {});
    expect((await fan.t.query(api.follows.feed, {}))?.items.map((i) => i.title)).toEqual(["Liman", "Sis"]);
    expect(await fan.t.query(api.notifications.unreadCount, {})).toBe(1);
  });
});

describe("reader stats", () => {
  test("readers along the main line, without the writer's own visits; strangers see nothing", async () => {
    const { t, owner, ada, fan, bookId, rootId } = await world();
    const two = await owner.t.mutation(api.chapters.create, { bookId, parentChapterId: rootId, title: "İki", content: "{}", status: "published" });
    for (const reader of [ada, fan]) await reader.t.mutation(api.reading.markChapterRead, { chapterId: rootId });
    await fan.t.mutation(api.reading.markChapterRead, { chapterId: two });
    await owner.t.mutation(api.reading.markChapterRead, { chapterId: rootId });

    const stats = await owner.t.query(api.stats.forBook, { bookId });
    expect(stats?.mainLine.map((c) => [c.title, c.readers])).toEqual([
      ["Sis", 2],
      ["İki", 1],
    ]);
    expect(stats?.readers).toBe(2);
    expect(stats?.reads).toBe(3);
    expect(await fan.t.query(api.stats.forBook, { bookId })).toBeNull();
    void t;
  });
});
