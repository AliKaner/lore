import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";

// Signs the user out everywhere: every session of theirs ends, with its
// refresh tokens, so no device can refresh it. Sessions that were expired but
// not yet swept go too.
export async function revokeAllSessions(ctx: MutationCtx, userId: string): Promise<void> {
  const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId });
  if (sessions.length > 0) {
    await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds: sessions.map((s) => s.sessionId) });
  }
}
