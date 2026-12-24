import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Pictures uploaded but never attached to anything (convex/uploads.ts).
crons.interval("sweep unclaimed uploads", { hours: 6 }, internal.uploads.sweepUnclaimed, {});
crons.interval("sweep orphaned files", { hours: 6 }, internal.uploads.sweepOrphanFiles, {});

// One-time recovery links and codes nobody used (convex/recovery.ts).
crons.interval("sweep expired recovery tokens", { hours: 1 }, internal.recovery.sweepExpired, {});

// Writing tables left idle for a day (convex/rooms.ts).
crons.interval("close idle writing rooms", { hours: 1 }, internal.rooms.sweepIdle, {});

export default crons;
