import { customCtx, customMutation } from "convex-helpers/server/customFunctions";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  mutation as rawMutation,
  query,
  internalMutation,
  internalQuery,
  internalAction,
} from "../_generated/server";
import { rateLimiter } from "../rateLimit";

// Everything convex/*.ts should import instead of "../_generated/server"
// (or "./_generated/server" from the top level). `query`, `internalMutation`,
// `internalQuery` and `internalAction` are untouched passthroughs — only
// `mutation`, the public write entry point, gets a rate limit check.
//
// Queries are deliberately NOT rate-limited here: Convex re-runs a query
// automatically whenever its underlying data changes, for every subscribed
// client. That's reactivity working as intended, not a user "request" — a
// blanket per-call limit on queries would throttle normal reactive updates
// (a desk screen going stale, a reader erroring mid-scroll), not abuse.
export { query, internalMutation, internalQuery, internalAction };
export type { MutationCtx, QueryCtx, ActionCtx } from "../_generated/server";

export const mutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => {
    const userId = await getAuthUserId(ctx);
    const status = await rateLimiter.limit(ctx, "mutationDefault", {
      key: userId ?? "anonymous",
    });
    if (!status.ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    return {};
  }),
);
