import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Pictures uploaded but never attached to anything (convex/uploads.ts).
crons.interval("sweep unclaimed uploads", { hours: 6 }, internal.uploads.sweepUnclaimed, {});
crons.interval("sweep orphaned files", { hours: 6 }, internal.uploads.sweepOrphanFiles, {});

export default crons;
