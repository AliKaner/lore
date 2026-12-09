/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const { t, authApi } = setupTest(modules);
  const author = await signInAsNewUser(t, authApi);
  const voter = await signInAsNewUser(t, authApi);
  const post = (as: typeof author, title = "Yeni özellik") =>
    as.t.mutation(api.wishlist.create, { title, body: "Bunu çok isterdim, çünkü yazarken işime yarar.", category: "feature" });
  // Rows seeded straight into the tables, so a post can carry more than a
  // batch (200) of votes and comments without hundreds of rate-limited calls.
  const seed = (postId: Id<"wishPosts">, votes: number, comments: number) =>
    t.run(async (ctx) => {
      // One account may hold many raw vote rows here: purge doesn't care who voted.
      for (let i = 0; i < votes; i++) {
        await ctx.db.insert("wishVotes", { postId, userId: author.userId, createdAt: i });
      }
      for (let i = 0; i < comments; i++) {
        await ctx.db.insert("wishComments", { postId, authorId: author.userId, body: `c${i}`, createdAt: i });
      }
    });
  const counts = (postId: Id<"wishPosts">) =>
    t.run(async (ctx) => ({
      votes: (await ctx.db.query("wishVotes").withIndex("by_post_and_user", (q) => q.eq("postId", postId)).collect()).length,
      comments: (await ctx.db.query("wishComments").withIndex("by_post", (q) => q.eq("postId", postId)).collect()).length,
    }));
  return { t, author, voter, post, seed, counts };
}

describe("wishlist.purge", () => {
  test("clears the votes and comments of a post that is already gone, and only those", async () => {
    const { t, author, voter, post, counts } = await setup();
    const doomed = await post(author, "Silinecek");
    const kept = await post(author, "Kalacak");
    await voter.t.mutation(api.wishlist.toggleVote, { postId: doomed });
    await voter.t.mutation(api.wishlist.addComment, { postId: doomed, body: "yorum" });
    await voter.t.mutation(api.wishlist.addComment, { postId: kept, body: "kalan yorum" });
    await t.run((ctx) => ctx.db.delete(doomed));

    await t.mutation(internal.wishlist.purge, { postId: doomed });
    expect(await counts(doomed)).toEqual({ votes: 0, comments: 0 });
    // The other post — its author's own vote, the comment, its counters — is untouched.
    expect(await counts(kept)).toEqual({ votes: 1, comments: 1 });
    expect(await t.run((ctx) => ctx.db.get(kept))).toMatchObject({ voteCount: 1, commentCount: 1 });
  });

  test("is safe to run again, and on a post that never had anything", async () => {
    const { t, author, post, counts } = await setup();
    const id = await post(author);
    await t.run((ctx) => ctx.db.delete(id));
    await t.mutation(internal.wishlist.purge, { postId: id });
    await t.mutation(internal.wishlist.purge, { postId: id });
    expect(await counts(id)).toEqual({ votes: 0, comments: 0 });
  });

  test("works in batches of 200: a lone run leaves the rest and schedules itself again", async () => {
    const { t, author, post, seed, counts } = await setup();
    const id = await post(author);
    await seed(id, 250, 210);
    const before = await counts(id);
    expect(before).toEqual({ votes: 251, comments: 210 }); // + the author's own vote
    await t.run((ctx) => ctx.db.delete(id));

    await t.mutation(internal.wishlist.purge, { postId: id });
    expect(await counts(id)).toEqual({ votes: 51, comments: 10 });
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toHaveLength(1);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts(id)).toEqual({ votes: 0, comments: 0 });
  });

  test("a batch that fits leaves nothing scheduled", async () => {
    const { t, author, post, seed } = await setup();
    const id = await post(author);
    await seed(id, 100, 100);
    await t.run((ctx) => ctx.db.delete(id));
    await t.mutation(internal.wishlist.purge, { postId: id });
    expect(await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).toEqual([]);
  });

  test("an exact multiple of the batch size still finishes (one harmless extra run)", async () => {
    const { t, author, post, seed, counts } = await setup();
    const id = await post(author);
    await seed(id, 199, 200); // 199 + the author's own vote = 200 votes
    await t.run((ctx) => ctx.db.delete(id));
    await t.mutation(internal.wishlist.purge, { postId: id });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts(id)).toEqual({ votes: 0, comments: 0 });
  });
});

describe("removePost uses purge for what doesn't fit in one pass", () => {
  test("a big post is removed at once, its leftovers go in the background", async () => {
    const { t, author, post, seed, counts } = await setup();
    const id = await post(author);
    await seed(id, 300, 0);
    await author.t.mutation(api.wishlist.removePost, { postId: id });
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
    expect((await counts(id)).votes).toBeGreaterThan(0);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts(id)).toEqual({ votes: 0, comments: 0 });
  });
});
