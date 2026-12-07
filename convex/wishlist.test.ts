/// <reference types="vite/client" />
import { describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const { t, authApi } = setupTest(modules);
  const person = async () => {
    const { t: as, userId } = await signInAsNewUser(t, authApi);
    return { as, userId };
  };
  const admin = await person();
  await t.run((ctx) => ctx.db.patch(admin.userId, { isAdmin: true }));
  return { t, person, admin };
}

const wish = (title: string, category: "feature" | "improvement" | "writing" | "other" = "feature") => ({
  title,
  body: "Bunu çok isterdim, çünkü yazarken işime yarar.",
  category,
});

describe("posting", () => {
  test("the author backs their own request from the start", async () => {
    const { person } = await setup();
    const ayse = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("  Koyu tema  "));
    const found = await ayse.as.query(api.wishlist.get, { postId });
    expect(found?.post).toMatchObject({ title: "Koyu tema", voteCount: 1, iVoted: true, status: "open", mine: true, commentCount: 0 });
  });

  test("title and text must be a sensible length, and posting needs a sign-in", async () => {
    const { t, person } = await setup();
    const ayse = await person();
    await expect(ayse.as.mutation(api.wishlist.create, { ...wish("abc") })).rejects.toThrow("Başlık en az 4 karakter olmalı.");
    await expect(ayse.as.mutation(api.wishlist.create, { ...wish("x".repeat(121)) })).rejects.toThrow("Başlık en fazla 120 karakter olabilir.");
    await expect(ayse.as.mutation(api.wishlist.create, { ...wish("Geçerli başlık"), body: "kısa" })).rejects.toThrow("İsteğini biraz daha anlat");
    await expect(t.mutation(api.wishlist.create, wish("Geçerli başlık"))).rejects.toThrow();
  });

  test("at most five requests a day", async () => {
    const { person } = await setup();
    const ayse = await person();
    for (let i = 0; i < 5; i++) await ayse.as.mutation(api.wishlist.create, wish(`İstek numara ${i}`));
    await expect(ayse.as.mutation(api.wishlist.create, wish("Altıncı istek"))).rejects.toThrow("Bugün çok fazla istek paylaştın");
  });
});

describe("voting", () => {
  test("one vote per person: voting again takes it back, and the count follows", async () => {
    const { t, person } = await setup();
    const ayse = await person();
    const can = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Koyu tema"));

    expect(await can.as.mutation(api.wishlist.toggleVote, { postId })).toEqual({ voted: true, voteCount: 2 });
    expect((await can.as.query(api.wishlist.get, { postId }))?.post).toMatchObject({ voteCount: 2, iVoted: true });
    expect((await ayse.as.query(api.wishlist.get, { postId }))?.post.iVoted).toBe(true);

    expect(await can.as.mutation(api.wishlist.toggleVote, { postId })).toEqual({ voted: false, voteCount: 1 });
    expect((await can.as.query(api.wishlist.get, { postId }))?.post).toMatchObject({ voteCount: 1, iVoted: false });

    // The author can take back their own vote too.
    expect(await ayse.as.mutation(api.wishlist.toggleVote, { postId })).toEqual({ voted: false, voteCount: 0 });
    expect(await ayse.as.mutation(api.wishlist.toggleVote, { postId })).toEqual({ voted: true, voteCount: 1 });

    const rows = await t.run((ctx) => ctx.db.query("wishVotes").collect());
    expect(rows).toHaveLength(1);
    const post = await t.run((ctx) => ctx.db.get(postId));
    expect(post?.voteCount).toBe(rows.length);
  });

  test("voteCount equals the number of vote rows after many voters", async () => {
    const { t, person } = await setup();
    const ayse = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Koyu tema"));
    const voters = [await person(), await person(), await person()];
    for (const voter of voters) await voter.as.mutation(api.wishlist.toggleVote, { postId });
    await voters[1].as.mutation(api.wishlist.toggleVote, { postId });
    const rows = await t.run((ctx) => ctx.db.query("wishVotes").withIndex("by_post_and_user", (q) => q.eq("postId", postId)).collect());
    expect(rows).toHaveLength(3);
    expect((await t.run((ctx) => ctx.db.get(postId)))?.voteCount).toBe(3);
  });

  test("done and declined requests take no votes", async () => {
    const { person, admin } = await setup();
    const ayse = await person();
    const can = await person();
    const doneId = await ayse.as.mutation(api.wishlist.create, wish("Bitmiş istek"));
    const declinedId = await ayse.as.mutation(api.wishlist.create, wish("Reddedilen istek"));
    await admin.as.mutation(api.wishlist.setStatus, { postId: doneId, status: "done" });
    await admin.as.mutation(api.wishlist.setStatus, { postId: declinedId, status: "declined" });
    await expect(can.as.mutation(api.wishlist.toggleVote, { postId: doneId })).rejects.toThrow("oy verilemez");
    await expect(can.as.mutation(api.wishlist.toggleVote, { postId: declinedId })).rejects.toThrow("oy verilemez");
    expect((await can.as.query(api.wishlist.get, { postId: doneId }))?.post.voteCount).toBe(1);
  });
});

describe("status", () => {
  test("only admins set it", async () => {
    const { person, admin } = await setup();
    const ayse = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Koyu tema"));
    await expect(ayse.as.mutation(api.wishlist.setStatus, { postId, status: "planned" })).rejects.toThrow("yalnızca yöneticiler");
    await admin.as.mutation(api.wishlist.setStatus, { postId, status: "planned" });
    expect((await ayse.as.query(api.wishlist.get, { postId }))?.post.status).toBe("planned");
  });

  test("posts by an admin are marked, and Plus members carry the badge", async () => {
    const { t, person, admin } = await setup();
    const ayse = await person();
    const adminPost = await admin.as.mutation(api.wishlist.create, wish("Yöneticinin isteği"));
    await ayse.as.mutation(api.wishlist.create, wish("Yazarın isteği"));
    await t.run((ctx) =>
      ctx.db.insert("memberships", { userId: ayse.userId, status: "active", provider: "admin", createdAt: 1, updatedAt: 1 }),
    );
    const items = await ayse.as.query(api.wishlist.list, { sort: "new" });
    const byId = new Map(items.map((item) => [item.id, item]));
    expect(byId.get(adminPost)).toMatchObject({ authorIsAdmin: true, authorHasPlus: false });
    const mine = items.find((item) => item.id !== adminPost);
    expect(mine).toMatchObject({ authorIsAdmin: false, authorHasPlus: true, mine: true });
  });
});

describe("removing", () => {
  test("only the author or an admin deletes a request, with its votes and comments", async () => {
    const { t, person, admin } = await setup();
    const ayse = await person();
    const can = await person();
    const first = await ayse.as.mutation(api.wishlist.create, wish("Birinci istek"));
    await can.as.mutation(api.wishlist.toggleVote, { postId: first });
    await can.as.mutation(api.wishlist.addComment, { postId: first, body: "Ben de isterim" });

    await expect(can.as.mutation(api.wishlist.removePost, { postId: first })).rejects.toThrow("yalnızca yazarı ya da bir yönetici");
    expect(await ayse.as.query(api.wishlist.get, { postId: first })).not.toBeNull();

    await ayse.as.mutation(api.wishlist.removePost, { postId: first });
    expect(await ayse.as.query(api.wishlist.get, { postId: first })).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("wishVotes").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("wishComments").collect())).toHaveLength(0);

    const second = await ayse.as.mutation(api.wishlist.create, wish("İkinci istek"));
    await admin.as.mutation(api.wishlist.removePost, { postId: second });
    expect(await ayse.as.query(api.wishlist.get, { postId: second })).toBeNull();
  });

  test("a big request is cleared in batches", async () => {
    const { t, person } = await setup();
    const ayse = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Kalabalık istek"));
    // 250 comments and votes, past one purge batch of 200.
    await t.run(async (ctx) => {
      for (let i = 0; i < 250; i++) {
        const userId = await ctx.db.insert("users", { xp: 0, level: 1 });
        await ctx.db.insert("wishVotes", { postId, userId, createdAt: 1 });
        await ctx.db.insert("wishComments", { postId, authorId: userId, body: "yorum", createdAt: 1 });
      }
    });
    vi.useFakeTimers();
    try {
      await ayse.as.mutation(api.wishlist.removePost, { postId });
      // The first batch leaves the rest to a follow-up purge.
      expect((await t.run((ctx) => ctx.db.query("wishVotes").collect())).length).toBeGreaterThan(0);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    } finally {
      vi.useRealTimers();
    }
    expect(await t.run((ctx) => ctx.db.query("wishVotes").collect())).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("wishComments").collect())).toHaveLength(0);
  });

  test("only the author or an admin deletes a comment, and the count follows", async () => {
    const { person, admin } = await setup();
    const ayse = await person();
    const can = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Koyu tema"));
    const byCan = await can.as.mutation(api.wishlist.addComment, { postId, body: "Katılıyorum" });
    const byAyse = await ayse.as.mutation(api.wishlist.addComment, { postId, body: "Teşekkürler" });
    expect((await can.as.query(api.wishlist.get, { postId }))?.post.commentCount).toBe(2);

    await expect(ayse.as.mutation(api.wishlist.removeComment, { commentId: byCan })).rejects.toThrow("yalnızca yazarı ya da bir yönetici");
    await can.as.mutation(api.wishlist.removeComment, { commentId: byCan });
    await admin.as.mutation(api.wishlist.removeComment, { commentId: byAyse });
    const found = await can.as.query(api.wishlist.get, { postId });
    expect(found?.post.commentCount).toBe(0);
    expect(found?.comments).toHaveLength(0);
  });

  test("comments are trimmed, bounded and listed oldest first", async () => {
    const { person } = await setup();
    const ayse = await person();
    const postId = await ayse.as.mutation(api.wishlist.create, wish("Koyu tema"));
    await expect(ayse.as.mutation(api.wishlist.addComment, { postId, body: "   " })).rejects.toThrow("Yorum boş olamaz.");
    await expect(ayse.as.mutation(api.wishlist.addComment, { postId, body: "x".repeat(2001) })).rejects.toThrow("en fazla 2000");
    await ayse.as.mutation(api.wishlist.addComment, { postId, body: " bir " });
    await ayse.as.mutation(api.wishlist.addComment, { postId, body: "iki" });
    const found = await ayse.as.query(api.wishlist.get, { postId });
    expect(found?.comments.map((comment) => comment.body)).toEqual(["bir", "iki"]);
    expect(found?.comments[0].mine).toBe(true);
  });
});

describe("next up", () => {
  test("is the most voted request still being worked through", async () => {
    const { t, person, admin } = await setup();
    const ayse = await person();
    expect(await ayse.as.query(api.wishlist.nextUp, {})).toBeNull();

    const small = await ayse.as.mutation(api.wishlist.create, wish("Az oylu istek"));
    const popular = await ayse.as.mutation(api.wishlist.create, wish("Çok oylu istek"));
    const voters = [await person(), await person()];
    for (const voter of voters) await voter.as.mutation(api.wishlist.toggleVote, { postId: popular });

    expect(await ayse.as.query(api.wishlist.nextUp, {})).toMatchObject({ id: popular, voteCount: 3, status: "open" });

    // Finished or declined requests stop counting, however loved.
    await admin.as.mutation(api.wishlist.setStatus, { postId: popular, status: "done" });
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(small);
    await admin.as.mutation(api.wishlist.setStatus, { postId: popular, status: "declined" });
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(small);

    // Planned and building ones still compete.
    await admin.as.mutation(api.wishlist.setStatus, { postId: popular, status: "building" });
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(popular);

    await admin.as.mutation(api.wishlist.setStatus, { postId: small, status: "done" });
    await admin.as.mutation(api.wishlist.setStatus, { postId: popular, status: "done" });
    expect(await ayse.as.query(api.wishlist.nextUp, {})).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("wishPosts").collect())).toHaveLength(2);
  });

  test("among equal votes the oldest wins, across statuses too", async () => {
    const { person, admin } = await setup();
    const ayse = await person();
    const older = await ayse.as.mutation(api.wishlist.create, wish("Eski istek"));
    const newer = await ayse.as.mutation(api.wishlist.create, wish("Yeni istek"));
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(older);
    // The newer one is in another status, still level on votes: the older stays.
    await admin.as.mutation(api.wishlist.setStatus, { postId: newer, status: "planned" });
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(older);
    await admin.as.mutation(api.wishlist.setStatus, { postId: older, status: "building" });
    expect((await ayse.as.query(api.wishlist.nextUp, {}))?.id).toBe(older);
  });
});

describe("listing", () => {
  test("sorts by votes, or newest first, and filters by status and category", async () => {
    const { person, admin } = await setup();
    const ayse = await person();
    const a = await ayse.as.mutation(api.wishlist.create, wish("Ilk istek", "writing"));
    const b = await ayse.as.mutation(api.wishlist.create, wish("Ikinci istek", "feature"));
    const c = await ayse.as.mutation(api.wishlist.create, wish("Ucuncu istek", "writing"));
    const voters = [await person(), await person()];
    for (const voter of voters) await voter.as.mutation(api.wishlist.toggleVote, { postId: b });
    await voters[0].as.mutation(api.wishlist.toggleVote, { postId: c });

    const ids = (items: { id: Id<"wishPosts"> }[]) => items.map((item) => item.id);
    const top = await ayse.as.query(api.wishlist.list, { sort: "top" });
    expect(ids(top)).toEqual([b, c, a]);
    expect(top.map((item) => item.voteCount)).toEqual([3, 2, 1]);
    expect(top.every((item) => item.iVoted)).toBe(true);
    const reader = await person();
    expect((await reader.as.query(api.wishlist.list, { sort: "top" })).map((item) => item.iVoted)).toEqual([false, false, false]);
    expect((await voters[0].as.query(api.wishlist.list, { sort: "top" })).map((item) => item.iVoted)).toEqual([true, true, false]);

    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "new" }))).toEqual([c, b, a]);
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "top", category: "writing" }))).toEqual([c, a]);
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "new", category: "writing" }))).toEqual([c, a]);

    await admin.as.mutation(api.wishlist.setStatus, { postId: b, status: "planned" });
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "top", status: "planned" }))).toEqual([b]);
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "new", status: "open" }))).toEqual([c, a]);
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "top", status: "all" }))).toEqual([b, c, a]);
    expect(ids(await ayse.as.query(api.wishlist.list, { sort: "top", status: "done" }))).toEqual([]);
  });

  test("previews are short and flat", async () => {
    const { person } = await setup();
    const ayse = await person();
    await ayse.as.mutation(api.wishlist.create, { title: "Uzun istek", body: `satır bir\n\nsatır iki ${"a".repeat(400)}`, category: "other" });
    const [item] = await ayse.as.query(api.wishlist.list, { sort: "top" });
    expect(item.preview.startsWith("satır bir satır iki")).toBe(true);
    expect(item.preview.length).toBeLessThanOrEqual(181);
    expect(item.preview.endsWith("…")).toBe(true);
  });
});
