import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import { internalMutation } from "../convex/_generated/server";
import { v } from "convex/values";
import schema from "../convex/schema";
import { retrySeedConflict } from "../convex/lib/seedRetry";

const modules = {
  "../convex/seed.ts": () => import("../convex/seed"),
  "../convex/units.ts": () => import("../convex/units"),
  "../convex/sensors.ts": () => import("../convex/sensors"),
  "../convex/_generated/api.js": () => import("../convex/_generated/api.js"),
};

test("seed replaces a partial import and can run again without duplicates", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  const token = "partial-import";
  await t.mutation(internal.seed.acquireLock, { token });
  const oldDevices = await t.mutation(internal.seed.importBase, { now: Date.now(), token });
  await t.mutation(internal.seed.releaseLock, { token });

  const first = await t.action(internal.seed.run);
  expect(first.devices).toBe(10);
  expect(first.measurements).toBeGreaterThan(8_000);
  expect(first.measurements).toBeLessThan(10_000);
  expect(await t.run((ctx) => ctx.db.get(oldDevices[0].deviceId))).toBeNull();

  const second = await t.action(internal.seed.run);
  expect(second.devices).toBe(first.devices);
  await t.run(async (ctx) => {
    expect(await ctx.db.query("teams").collect()).toHaveLength(6);
    expect(await ctx.db.query("devices").collect()).toHaveLength(10);
    expect(await ctx.db.query("tickets").collect()).toHaveLength(1);
    const deviceIds = new Set((await ctx.db.query("devices").collect()).map((d) => d._id));
    const measurements = await ctx.db.query("measurements").take(1000);
    expect(measurements).toHaveLength(1000);
    expect(measurements.every((row) => deviceIds.has(row.deviceId))).toBe(true);
  });
}, 120_000);

test("an active reset excludes a second caller and expired leases can be recovered", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  expect(await t.mutation(internal.seed.acquireLock, { token: "first" })).toBe(true);
  expect(await t.mutation(internal.seed.acquireLock, { token: "second" })).toBe(false);
  await t.run(async (ctx) => {
    const lock = (await ctx.db.query("seedLock").first())!;
    await ctx.db.patch(lock._id, { expiresAt: Date.now() - 1 });
  });
  expect(await t.mutation(internal.seed.acquireLock, { token: "second" })).toBe(true);
  await t.mutation(internal.seed.releaseLock, { token: "first" });
  await expect(t.mutation(internal.seed.clearPage, { table: "teams", token: "first", cursor: null, deletedSoFar: 0 })).rejects.toThrow("Seed-Sperre");
  expect((await t.mutation(internal.seed.clearPage, { table: "teams", token: "second", cursor: null, deletedSoFar: 0 })).deleted).toBe(0);
});

test("clearing resumes after a partial clear and uses small batches", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  await t.run(async (ctx) => {
    for (let i = 0; i < 2500; i++) {
      await ctx.db.insert("teams", { key: `team-${i}`, name: "Partial seed", description: "" });
    }
  });
  await t.mutation(internal.seed.acquireLock, { token: "partial-clear" });
  expect((await t.mutation(internal.seed.clearPage, { table: "teams", token: "partial-clear", cursor: null, deletedSoFar: 0 })).deleted).toBe(1000);
  await t.mutation(internal.seed.releaseLock, { token: "partial-clear" });
  const result = await t.action(internal.seed.clear);
  expect(result.teams).toBe(1500);
  expect(await t.run((ctx) => ctx.db.query("teams").collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query("seedLock").collect())).toHaveLength(0);
});

test("mutation conflicts and write-rate limits retry the failed block, while application errors propagate", async () => {
  let calls = 0;
  expect(await retrySeedConflict(async () => {
    calls++;
    if (calls === 1) throw new Error('Documents read from or written to the "measurements" table changed while this mutation was being run and on every subsequent retry.');
    return 250;
  })).toBe(250);
  expect(calls).toBe(2);
  calls = 0;
  expect(await retrySeedConflict(async () => {
    calls++;
    if (calls === 1) throw new Error("Too many writes per second. Your deployment is limited to 4 MiB bytes written per second.");
    return 500;
  }, { rateLimitDelayMs: 1 })).toBe(500);
  expect(calls).toBe(2);
  calls = 0;
  await expect(retrySeedConflict(async () => {
    calls++;
    throw new Error("Invalid seed data");
  })).rejects.toThrow("Invalid seed data");
  expect(calls).toBe(1);
});

test("overlapping clears finish serially instead of deleting the same batch", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  await t.run(async (ctx) => {
    for (let i = 0; i < 700; i++) {
      await ctx.db.insert("teams", { key: `team-${i}`, name: "Old seed", description: "" });
    }
  });
  const results = await Promise.all([t.action(internal.seed.clear), t.action(internal.seed.clear)]);
  expect(results.reduce((total, result) => total + result.teams, 0)).toBe(700);
  expect(await t.run((ctx) => ctx.db.query("teams").collect())).toHaveLength(0);
  expect(await t.run((ctx) => ctx.db.query("seedLock").collect())).toHaveLength(0);
});

test("a failed import releases its lease so the next reset can start", async () => {
  const t = convexTest({
    schema,
    transactionLimits: true,
    modules: {
      ...modules,
      "../convex/seed.ts": async () => ({
        ...await import("../convex/seed"),
        importBase: internalMutation({
          args: { now: v.number(), token: v.string() },
          handler: async () => { throw new Error("Interrupted import"); },
        }),
      }),
    },
  });
  await expect(t.action(internal.seed.run)).rejects.toThrow("Interrupted import");
  expect(await t.run((ctx) => ctx.db.query("seedLock").collect())).toHaveLength(0);
  expect(await t.mutation(internal.seed.acquireLock, { token: "next-run" })).toBe(true);
});

test("starting a background reset is idempotent and its completion is observable", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  await t.run(async (ctx) => {
    for (let i = 0; i < 700; i++) {
      await ctx.db.insert("teams", { key: `team-${i}`, name: "Old seed", description: "" });
    }
  });
  const args = { requestId: "same-cli-request", clearOnly: true };
  const jobId = await t.mutation(internal.seed.start, args);
  expect(await t.mutation(internal.seed.start, args)).toBe(jobId);
  for (let i = 0; i < 100; i++) {
    const state = await t.query(internal.seed.status, { jobId });
    if (state.status === "done") {
      expect(state.result?.teams).toBe(700);
      expect(await t.run((ctx) => ctx.db.query("teams").collect())).toHaveLength(0);
      return;
    }
    expect(state.status).not.toBe("failed");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("Scheduled reset did not finish");
});

test("status reports committed batch progress and detects an expired worker", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  const jobId = await t.run((ctx) => ctx.db.insert("seedJobs", { requestId: "progress", status: "queued" }));
  await t.mutation(internal.seed.acquireLock, { token: "worker", jobId });
  await t.mutation(internal.seed.clearPage, { token: "worker", table: "teams", cursor: null, deletedSoFar: 0 });
  expect((await t.query(internal.seed.status, { jobId })).progress).toContain("Lösche teams: 0 Einträge");
  await t.run(async (ctx) => {
    const lock = (await ctx.db.query("seedLock").first())!;
    await ctx.db.patch(lock._id, { expiresAt: Date.now() - 1 });
  });
  expect((await t.query(internal.seed.status, { jobId })).status).toBe("failed");
});

test("ensureDemoUnits populates the 10 demo apartments idempotently so sensors can be assigned without manual seeding", async () => {
  const t = convexTest({ schema, modules, transactionLimits: true });
  expect(await t.query(api.units.list)).toHaveLength(0);

  const first = await t.mutation(api.units.ensureDemoUnits, {});
  expect(first.inserted).toBe(10);
  const units = await t.query(api.units.list);
  expect(units).toHaveLength(10);

  const second = await t.mutation(api.units.ensureDemoUnits, {});
  expect(second.inserted).toBe(0);

  const registered = await t.mutation(api.sensors.register, {
    name: "ESP Test",
    unitExternalId: "unt-a80ad179fd0b",
  });
  expect(registered.sensorId).toBeDefined();
});
