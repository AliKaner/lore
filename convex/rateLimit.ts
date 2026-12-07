import { RateLimiter, MINUTE, HOUR, DAY } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

// Application-layer request limits, shared by web, mobile and desktop —
// they all call the same deployment. Sign-in itself is NOT handled here:
// @convex-dev/auth's password component already rate-limits password
// verification on its own (see RATE_LIMITED in its result union), before
// any of our code runs.
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  // Baseline safety net applied to every public mutation (see
  // convex/lib/functions.ts). Generous enough for normal use — autosave,
  // quick successive edits — but caps a runaway client or script.
  mutationDefault: { kind: "token bucket", rate: 120, period: MINUTE, capacity: 60 },

  // Creating a new chapter or branch — much rarer than editing an existing
  // one, so this can be tight.
  chapterWrite: { kind: "token bucket", rate: 30, period: MINUTE, capacity: 10 },

  // The editor autosaves every 1.5s of inactivity (ChapterForm.tsx,
  // AUTOSAVE_MS) — a sustained writing session can hit ~40/min on its own.
  // Keep this clearly above that so normal typing is never throttled.
  chapterAutosave: { kind: "token bucket", rate: 90, period: MINUTE, capacity: 30 },

  // Creating a new book/world is rare in normal use; keep it tight.
  bookCreate: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },

  // Likes, follows, comments — cheap individually, but a common bot vector.
  socialAction: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 20 },

  // Messages to the Booktions team (convex/support.ts).
  supportSend: { kind: "token bucket", rate: 20, period: HOUR, capacity: 8 },

  // Wish list: new requests are rare (5 a day), comments a little freer
  // (convex/wishlist.ts).
  wishPost: { kind: "token bucket", rate: 5, period: DAY, capacity: 5 },
  wishComment: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },

  // Global (not per-user — there's no user yet) brake on account creation,
  // to slow down bot sign-up farms. Checked inside users.createUser.
  signUp: { kind: "fixed window", rate: 50, period: HOUR },
});
