import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { parseSensorPayload } from "../convex/lib/sensorPayload";

const modules = {
  "../convex/http.ts": () => import("../convex/http"),
  "../convex/sensors.ts": () => import("../convex/sensors"),
  "../convex/_generated/api.js": () => import("../convex/_generated/api.js"),
};

async function registered(name = "ESP Wohnzimmer") {
  const t = convexTest({ schema, modules });
  const { sensorId, ingestUrl } = await t.mutation(api.sensors.register, { name });
  const path = new URL(ingestUrl, "https://example.convex.site").pathname;
  const post = (body: unknown) => t.fetch(path, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  return { t, sensorId, path, post };
}

test("a registered device can post readings to its own URL", async () => {
  const { t, sensorId, path, post } = await registered();
  expect(path).toMatch(/^\/sensors\/[0-9a-f]{32}$/);

  const res = await post({ internetOk: true, temperatureC: 21.4, rssi: -61 });
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ ok: true, sensor: "ESP Wohnzimmer", accepted: 1 });

  const [reading] = await t.query(api.sensors.readings, { sensorId });
  expect(reading).toMatchObject({ internetOk: true, temperatureC: 21.4, extra: { rssi: -61 } });
  const [sensor] = await t.query(api.sensors.list, {});
  expect(sensor!.lastSeenAt).toBe(reading!.receivedAt);
  expect(sensor!.latest?._id).toBe(reading!._id);
});

test("buffered readings keep the device time and resending them adds no duplicates", async () => {
  const { t, sensorId, post } = await registered();
  const now = Date.now();
  const batch = [
    { measuredAt: Math.floor((now - 6 * 60_000) / 1000), internetOk: false },
    { measuredAt: now - 3 * 60_000, internetOk: false },
  ];
  expect(await (await post(batch)).json()).toMatchObject({ accepted: 2, duplicates: 0 });
  expect(await (await post({ readings: batch })).json()).toMatchObject({ accepted: 0, duplicates: 2 });

  const rows = await t.query(api.sensors.readings, { sensorId });
  expect(rows.map((r) => r.measuredAt)).toEqual([now - 3 * 60_000, Math.floor((now - 6 * 60_000) / 1000) * 1000]);
});

test("unknown URLs and invalid bodies are rejected with a readable error", async () => {
  const { t, post } = await registered();
  expect((await t.fetch("/sensors/0123456789abcdef0123456789abcdef", { method: "POST", body: "{}" })).status).toBe(404);
  expect((await post("not json")).status).toBe(400);
  const bad = await post({ temperatureC: "warm" });
  expect(bad.status).toBe(400);
  expect((await bad.json()).error).toContain("temperatureC");
});

test("GET on the URL confirms the device, and deleting it removes its readings", async () => {
  const { t, sensorId, path, post } = await registered("Flur");
  await post({ internetOk: true });
  expect(await (await t.fetch(path)).json()).toMatchObject({ ok: true, name: "Flur" });

  await t.mutation(api.sensors.remove, { sensorId });
  await t.finishAllScheduledFunctions(() => {});
  expect((await t.fetch(path)).status).toBe(404);
  await t.run(async (ctx) => expect(await ctx.db.query("sensorReadings").collect()).toHaveLength(0));
});

test("device clocks without real time fall back to the receive time", () => {
  const receivedAt = Date.UTC(2026, 10, 28, 14, 0);
  const result = parseSensorPayload([{ measuredAt: 12_345 }, { measuredAt: receivedAt + 3_600_000 }, {}], receivedAt);
  expect(result.ok && result.readings.map((r) => [r.measuredAt, r.hasDeviceTime])).toEqual([
    [receivedAt, false],
    [receivedAt, false],
    [receivedAt, false],
  ]);
  expect(parseSensorPayload({ internetOk: 1 }, receivedAt)).toMatchObject({ ok: true, readings: [{ internetOk: true }] });
});
