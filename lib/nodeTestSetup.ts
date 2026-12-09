// Node 32-bit timers: a delay above 2^31-1 ms (about 24.8 days) fires after 1 ms instead.
// Convex schedules some jobs 30 days out (emptying the trash), and convex-test runs those
// through setTimeout, so under real timers they fired at once and printed a
// TimeoutOverflowWarning. Clamping keeps them waiting, as in production.
const MAX_DELAY = 2 ** 31 - 1;
const realSetTimeout = globalThis.setTimeout;

globalThis.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
  realSetTimeout(handler, delay !== undefined && delay > MAX_DELAY ? MAX_DELAY : delay, ...args)) as typeof setTimeout;
