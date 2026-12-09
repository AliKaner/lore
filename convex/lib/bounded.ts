import type { QueryCtx } from "./functions";

// A transaction reads at most 16 MiB; a chapter alone may weigh up to 1 MiB.
// Reads that bring chapters' full text stop with this much headroom left, so
// a book full of long chapters can't make a query or mutation fail outright.
export const READ_RESERVE_BYTES = 2 * 1024 * 1024;

type Meta = { meta: Pick<QueryCtx["meta"], "getTransactionMetrics"> };

// Takes at most `max` rows from a query, and fewer if the transaction's read
// budget is nearly spent. `more` tells that rows were left behind.
export async function takeBounded<T>(
  ctx: Meta,
  rows: AsyncIterable<T>,
  max: number,
  reserve = READ_RESERVE_BYTES,
): Promise<{ rows: T[]; more: boolean }> {
  const out: T[] = [];
  for await (const row of rows) {
    if (out.length >= max) return { rows: out, more: true };
    out.push(row);
    if ((await ctx.meta.getTransactionMetrics()).bytesRead.remaining < reserve) {
      return { rows: out, more: true };
    }
  }
  return { rows: out, more: false };
}
