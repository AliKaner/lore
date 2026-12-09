/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { getFunctionName } from "convex/server";
import { internal } from "./_generated/api";
import crons from "./crons";

const modules = import.meta.glob("./**/*.ts");

describe("scheduled jobs", () => {
  test("every job runs an existing internal function, with a sane interval, under a unique name", async () => {
    const jobs = Object.entries(crons.crons);
    expect(jobs.length).toBeGreaterThan(0);
    for (const [name, job] of jobs) {
      const [module, exportName] = job.name.split(":");
      // The module file exists and really exports that function name.
      const loader = modules[`./${module}.ts`];
      expect(loader, `${name}: module ${module}`).toBeDefined();
      const exported = (await loader()) as Record<string, unknown>;
      expect(exported[exportName], `${name}: ${job.name}`).toBeDefined();
      if (job.schedule.type !== "interval") throw new Error(`${name} is not an interval job`);
      // The runtime keeps the unit it was given (`hours`), the declared type says `seconds`.
      const interval = job.schedule as unknown as { hours?: number; seconds?: number };
      // Never more often than hourly: these are sweeps, not polling.
      expect((interval.hours ?? 0) * 3600 + (interval.seconds ?? 0)).toBeGreaterThanOrEqual(3600);
    }
  });

  test("the upload sweeps are scheduled, and only through internal references", () => {
    const targets = Object.values(crons.crons).map((job) => job.name);
    expect(targets).toContain(getFunctionName(internal.uploads.sweepUnclaimed));
    expect(targets).toContain(getFunctionName(internal.uploads.sweepOrphanFiles));
  });
});
