import { describe, expect, test } from "vitest";
import { READ_RESERVE_BYTES, takeBounded } from "./lib/bounded";

async function* rowsOf(n: number, seen?: { pulled: number }) {
  for (let i = 0; i < n; i++) {
    if (seen) seen.pulled++;
    yield i;
  }
}

// remaining[i] is what the budget reads after the (i+1)-th row; the last
// value repeats.
function ctxWith(remaining: number[]) {
  let calls = 0;
  return {
    calls: () => calls,
    meta: {
      getTransactionMetrics: async () => {
        const r = remaining[Math.min(calls, remaining.length - 1)];
        calls++;
        return { bytesRead: { used: 0, remaining: r } } as never;
      },
    },
  };
}

const PLENTY = READ_RESERVE_BYTES * 8;

describe("takeBounded", () => {
  test("an empty source is exhausted, not 'more'", async () => {
    expect(await takeBounded(ctxWith([PLENTY]), rowsOf(0), 5)).toEqual({ rows: [], more: false });
  });

  test("a source smaller than max is exhausted", async () => {
    expect(await takeBounded(ctxWith([PLENTY]), rowsOf(3), 5)).toEqual({ rows: [0, 1, 2], more: false });
  });

  test("a source of exactly max rows is exhausted (no phantom 'more')", async () => {
    expect(await takeBounded(ctxWith([PLENTY]), rowsOf(5), 5)).toEqual({ rows: [0, 1, 2, 3, 4], more: false });
  });

  test("one row beyond max reports more and stops pulling", async () => {
    const seen = { pulled: 0 };
    const out = await takeBounded(ctxWith([PLENTY]), rowsOf(100, seen), 5);
    expect(out).toEqual({ rows: [0, 1, 2, 3, 4], more: true });
    expect(seen.pulled).toBe(6);
  });

  test("max 0 on a non-empty source takes nothing and reports more", async () => {
    expect(await takeBounded(ctxWith([PLENTY]), rowsOf(2), 0)).toEqual({ rows: [], more: true });
  });

  test("a spent read budget stops early, keeping the row just read", async () => {
    const ctx = ctxWith([PLENTY, PLENTY, READ_RESERVE_BYTES - 1]);
    const out = await takeBounded(ctx, rowsOf(50), 50);
    expect(out).toEqual({ rows: [0, 1, 2], more: true });
  });

  test("budget exactly at the reserve is still fine", async () => {
    const out = await takeBounded(ctxWith([READ_RESERVE_BYTES]), rowsOf(4), 10);
    expect(out).toEqual({ rows: [0, 1, 2, 3], more: false });
  });

  test("a custom reserve overrides the default", async () => {
    const out = await takeBounded(ctxWith([500]), rowsOf(9), 9, 1_000);
    expect(out).toEqual({ rows: [0], more: true });
  });

  test("budget exhausted on the very last row still says more (conservative)", async () => {
    const out = await takeBounded(ctxWith([PLENTY, 0]), rowsOf(2), 10);
    expect(out.rows).toEqual([0, 1]);
    expect(out.more).toBe(true);
  });
});
