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

  // Reporting a writing or comment, and adding co-authors to a writing:
  // both can be used to pester someone, so they're tight.
  reportCreate: { kind: "token bucket", rate: 10, period: HOUR, capacity: 5 },
  memberAdd: { kind: "token bucket", rate: 20, period: HOUR, capacity: 10 },
  // The same writer inviting the same person again (after a decline or a
  // cancel): one retry, then a day's wait. Keyed per owner and invitee.
  memberReinvite: { kind: "token bucket", rate: 1, period: DAY, capacity: 2 },

  // Messages to the Booktions team (convex/support.ts).
  supportSend: { kind: "token bucket", rate: 20, period: HOUR, capacity: 8 },

  // Wish list: new requests are rare (5 a day), comments a little freer
  // (convex/wishlist.ts).
  wishPost: { kind: "token bucket", rate: 5, period: DAY, capacity: 5 },
  wishComment: { kind: "token bucket", rate: 30, period: HOUR, capacity: 10 },

  // Upload URLs (convex/files.ts): picking pictures is occasional, a batch
  // of gallery images is the burst.
  uploadUrl: { kind: "token bucket", rate: 60, period: HOUR, capacity: 20 },

  // Global (not per-user — there's no user yet) ceiling on account creation,
  // to slow down bot sign-up farms. Checked inside users.createUser. The
  // createUser hook only receives the sign-in method, not the caller's IP,
  // so no per-client key is possible here; the ceiling is therefore high
  // enough that a single script cannot block everyone's registration, and
  // only a real flood trips it.
  signUp: { kind: "fixed window", rate: 500, period: HOUR },

  // Wrong guesses at a room's password (convex/rooms.ts), keyed per writer
  // and room: 5 tries, then one more every two minutes.
  roomPassword: { kind: "token bucket", rate: 5, period: 10 * MINUTE, capacity: 5 },

  // Redeeming a Plus gift code (convex/giftCodes.ts): wrong guesses are
  // counted per writer, 5 tries, then one more every two minutes.
  giftCodeGuess: { kind: "token bucket", rate: 5, period: 10 * MINUTE, capacity: 5 },

  // Messages in a writing room's chat (convex/rooms.ts): 20 a minute per
  // writer.
  roomChat: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },

  // Creating a reading list (convex/readingLists.ts): rare, and capped at
  // 30 per reader besides.
  listCreate: { kind: "token bucket", rate: 20, period: HOUR, capacity: 10 },

  // Reading groups (convex/groups.ts): making one is rare; invitations can
  // be used to pester someone, so they are tight, and asking the same person
  // again is limited per pair as with co-authors; sharing a writing rings
  // every member.
  groupCreate: { kind: "token bucket", rate: 5, period: DAY, capacity: 5 },
  groupInvite: { kind: "token bucket", rate: 20, period: HOUR, capacity: 10 },
  groupReinvite: { kind: "token bucket", rate: 1, period: DAY, capacity: 2 },
  groupShare: { kind: "token bucket", rate: 20, period: HOUR, capacity: 10 },

  // Spelling suggestions a group reader leaves on a chapter (convex/typos.ts).
  typoSuggest: { kind: "token bucket", rate: 60, period: HOUR, capacity: 30 },

  // Account recovery (convex/recovery.ts, convex/email.ts). Mail is the
  // expensive and abusable part, so it is limited three ways: per address (nobody
  // can be mail-bombed), per account, and per day for the whole deployment
  // (emailDaily: its size comes from EMAIL_DAILY_CAP, so it is passed inline).
  emailPerAddress: { kind: "token bucket", rate: 6, period: HOUR, capacity: 6 },
  // Verification codes sent for one account.
  emailPerUser: { kind: "token bucket", rate: 5, period: HOUR, capacity: 5 },
  // "Forgot password" requests, per typed username or address, and per
  // account behind it. The first answers the same for known and unknown
  // names; the second only ever stops a send, silently.
  resetRequest: { kind: "token bucket", rate: 5, period: HOUR, capacity: 5 },
  resetPerUser: { kind: "token bucket", rate: 3, period: HOUR, capacity: 3 },
  // Submissions on one reset link.
  resetToken: { kind: "token bucket", rate: 10, period: HOUR, capacity: 10 },
  // Wrong guesses at the verification code of a new recovery address, per account.
  verifyEmailGuess: { kind: "token bucket", rate: 10, period: HOUR, capacity: 10 },
  // Wrong recovery codes, per account (or per typed name when there is none, so
  // the answer doesn't tell the two apart): 5 tries, then one every 3 minutes.
  recoveryCodeGuess: { kind: "token bucket", rate: 3, period: 10 * MINUTE, capacity: 5 },
});
