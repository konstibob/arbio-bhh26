import { expect, test } from "bun:test";
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { parseSensorPayload } from "../convex/lib/sensorPayload";

const modules = {
  "../convex/http.ts": () => import("../convex/http"),
  "../convex/sensors.ts": () => import("../convex/sensors"),
  "../convex/units.ts": () => import("../convex/units"),
  "../convex/seed.ts": () => import("../convex/seed"),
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

test("readings belong to the apartment the device was in when they arrived", async () => {
  const { t, sensorId, post } = await registered();
  const loft = await t.mutation(api.units.create, { name: "Loft 4", city: "Berlin", building: "Neubau" });
  const studio = await t.mutation(api.units.create, { name: "Studio 1", city: "Wien", building: "Altbau" });
  expect(loft.externalId).toMatch(/^unt-app-/);

  await t.mutation(api.sensors.assign, { sensorId, unitExternalId: loft.externalId });
  await post({ internetOk: false });
  await t.mutation(api.sensors.assign, { sensorId, unitExternalId: studio.externalId });
  await post({ internetOk: true });

  const [sensor] = await t.query(api.sensors.list, {});
  expect(sensor!.unit?.name).toBe("Studio 1");
  const live = await t.query(api.sensors.byUnit, { since: 0 });
  expect(live.map((u) => [u.unitExternalId, u.readings.map((r) => r.internetOk)])).toEqual([[studio.externalId, [true]]]);
  const loftHistory = await t.run((ctx) =>
    ctx.db.query("sensorReadings").withIndex("by_unit_measured", (q) => q.eq("unitExternalId", loft.externalId)).collect(),
  );
  expect(loftHistory.map((r) => r.internetOk)).toEqual([false]);

  await expect(t.mutation(api.sensors.assign, { sensorId, unitExternalId: "unt-missing" })).rejects.toThrow("Wohnung");
  await t.mutation(api.units.remove, { externalId: studio.externalId });
  expect((await t.query(api.sensors.list, {}))[0]!.unitExternalId).toBeUndefined();
});

test("the demo reset keeps apartments created in the app", async () => {
  const t = convexTest({ schema, modules });
  const { externalId } = await t.mutation(api.units.create, { name: "Eigene Wohnung", city: "Berlin", building: "Neubau" });
  await t.run((ctx) =>
    ctx.db.insert("units", {
      externalId: "unt-demo", ref: "LST-1", name: "Demo", unitType: "studio", propertyName: "Demo", buildingRef: "BLD-1",
      address: "", city: "Berlin", country: "DE", maxOccupancy: 2,
    }),
  );
  await t.mutation(internal.seed.acquireLock, { token: "reset" });
  expect((await t.mutation(internal.seed.clearPage, { table: "units", token: "reset", cursor: null, deletedSoFar: 0 })).deleted).toBe(1);
  expect((await t.query(api.units.list, {})).map((u) => u.externalId)).toEqual([externalId]);
});

test("LAN discovery upgrades a bench sensor in place and pairs only its own firmware", async () => {
  const t = convexTest({ schema, modules });
  const hardwareId = "aabbcc001122";
  const secret = "15".repeat(32);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  const fingerprint = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  const claim = (proof: string) => t.fetch("/device/claim", {
    method: "POST", headers: { Authorization: "Bearer " + proof, "X-Arbio-Device": hardwareId },
  });
  expect((await claim(secret)).status).toBe(404);
  const sensorId = await t.mutation(api.sensors.foundNearby, { hardwareId, lanTemperatureC: 22 });
  const unit = await t.mutation(api.units.create, { name: "Probe", building: "Haus", city: "Berlin" });
  await t.mutation(api.sensors.assign, { sensorId, unitExternalId: unit.externalId });
  expect((await claim(secret)).status).toBe(404);
  expect(await t.mutation(api.sensors.foundNearby, { hardwareId, fingerprint })).toBe(sensorId);
  await expect(t.mutation(api.sensors.foundNearby, { hardwareId, fingerprint: "cf".repeat(32) })).rejects.toThrow();
  expect((await claim("ff".repeat(32))).status).toBe(404);
  const [visible] = await t.query(api.sensors.list, {});
  expect(visible!.ingestKey).toBeUndefined();
  expect(visible!.ingestUrl).toBeUndefined();
  expect(visible!.lastSeenAt).toBeUndefined();
  const response = await claim(secret);
  expect(response.status).toBe(200);
  const path = "/sensors/" + await response.text();
  const probe = await t.fetch("/device/probe");
  expect(probe.headers.get("X-Arbio-Probe")).toBe("wifi-v1");
  expect((await probe.arrayBuffer()).byteLength).toBe(32768);
  expect((await t.fetch(path, { method: "POST", body: JSON.stringify({
    temperatureC: 23.2, humidityPct: 45, rssi: -54, internetOk: true, mbps: 1.86,
  }) })).status).toBe(200);
  const sensors = await t.query(api.sensors.list, {});
  expect(sensors).toHaveLength(1);
  expect(sensors[0]!.latest).toMatchObject({ unitExternalId: unit.externalId, temperatureC: 23.2, extra: { humidityPct: 45, rssi: -54 } });
  await t.mutation(api.sensors.remove, { sensorId });
  expect((await claim(secret)).status).toBe(404);
  expect((await t.fetch(path, {method: "POST", body: "{}"})).status).toBe(404);
});

test("the reference sensor offset applies once to LAN, detail, latest and apartment views", async () => {
  const t = convexTest({ schema, modules });
  const hardwareId = "aca704c1ed30";
  const sensorId = await t.mutation(api.sensors.foundNearby, { hardwareId, lanTemperatureC: 27.5, lanHumidityPct: 48 });
  const unit = await t.mutation(api.units.create, { name: "Kalibrierung", building: "Haus", city: "Berlin" });
  await t.mutation(api.sensors.assign, { sensorId, unitExternalId: unit.externalId });
  await t.run(async ctx => ctx.db.insert("sensorReadings", {
    sensorId, unitExternalId: unit.externalId, receivedAt: 4, measuredAt: 4, temperatureC: 27.5, extra: {humidityPct: 48},
  }));
  const [card] = await t.query(api.sensors.list, {});
  expect(card).toMatchObject({ lanTemperatureC: 22.5, lanHumidityPct: 48, latest: { temperatureC: 22.5 } });
  expect((await t.query(api.sensors.readings, {sensorId}))[0]?.temperatureC).toBe(22.5);
  expect((await t.query(api.sensors.byUnit, {since: 0}))[0]?.readings[0]?.temperatureC).toBe(22.5);
  const other = await t.mutation(api.sensors.foundNearby, { hardwareId: "aabbccddee00", lanTemperatureC: 18 });
  const key = (await t.run(ctx => ctx.db.get(sensorId)))!.ingestKey;
  for (const offsetC of [-4.3, 1.2, 0]) {
    await t.mutation(api.sensors.setTemperatureOffset, { sensorId, offsetC });
    const response = await t.fetch("/sensors/" + key, {
      method: "POST", body: JSON.stringify({ temperatureC: 27.5 }),
    });
    expect(response.headers.get("X-Arbio-Temperature-Offset-C")).toBe(String(offsetC));
    const adjusted = 27.5 + offsetC;
    const cards = await t.query(api.sensors.list, {});
    expect(cards.find(s => s._id === sensorId)).toMatchObject({
      temperatureOffsetC: offsetC, lanTemperatureC: adjusted, rawTemperatureC: 27.5, latest: { temperatureC: adjusted },
    });
    expect(cards.find(s => s._id === other)).toMatchObject({ temperatureOffsetC: 0, lanTemperatureC: 18 });
    expect((await t.query(api.sensors.readings, {sensorId})).every(r => r.temperatureC === adjusted)).toBe(true);
    expect((await t.query(api.sensors.byUnit, {since: 0}))[0]?.readings[0]?.temperatureC).toBe(adjusted);
  }
  await expect(t.mutation(api.sensors.setTemperatureOffset, { sensorId, offsetC: NaN })).rejects.toThrow();
  expect((await t.run(ctx => ctx.db.query("sensorReadings").first()))?.temperatureC).toBe(27.5);
});

test("a manual Wi-Fi refresh appears in device history without counting as a cloud upload", async () => {
  const t = convexTest({ schema, modules });
  const identity = { hardwareId: "aca704c1ed30", fingerprint: "af".repeat(32) };
  const sample = { ...identity, lanTemperatureC: 27.5, lanHumidityPct: 40, lanRssi: -52 };
  const sensorId = await t.mutation(api.sensors.foundNearby, sample);
  const sensor = (await t.run(ctx => ctx.db.get(sensorId)))!;
  const unit = await t.mutation(api.units.create, { name: "Probe", building: "Haus", city: "Berlin" });
  await t.mutation(api.sensors.assign, { sensorId, unitExternalId: unit.externalId });
  const start = Date.now() - 10_000;
  await t.mutation(internal.sensors.ingest, {
    ingestKey: sensor.ingestKey, receivedAt: start,
    readings: [{ measuredAt: start, hasDeviceTime: true, internetOk: false }],
  });
  const history = () => t.query(api.sensors.readings, { sensorId, includeLan: true });
  expect(await history()).toHaveLength(1);
  for (const observedAt of [start + 1000, start + 2000, start + 1000]) {
    await t.mutation(api.sensors.foundNearby, { ...sample, observedAt });
  }
  await expect(t.mutation(api.sensors.foundNearby, { ...sample, fingerprint: "aa".repeat(32), observedAt: start + 3000 })).rejects.toThrow();
  const rows = await history();
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ source: "lan", observedAt: start + 2000, temperatureC: 22.5, extra: { humidityPct: 40, rssi: -52 } });
  expect(rows[0]!.receivedAt).toBeGreaterThanOrEqual(start + 2000);
  expect(rows[0]!.measuredAt).toBeUndefined();
  expect(rows[0]!.internetOk).toBeUndefined();
  expect(rows[1]).toMatchObject({ source: "lan", observedAt: start + 1000 });
  expect(rows[2]).toMatchObject({ source: "upload", measuredAt: start });
  expect(await t.query(api.sensors.readings, { sensorId })).toHaveLength(1);
  expect((await t.query(api.sensors.list, {}))[0]!.lastSeenAt).toBe(start);
  expect((await t.query(api.sensors.byUnit, { since: 0 }))[0]!.readings).toHaveLength(1);
  await t.mutation(api.sensors.remove, { sensorId });
  await t.finishAllScheduledFunctions(() => {});
  expect(await history()).toHaveLength(0);
});

test("LAN discovery can assign a unit directly while keeping existing assignments when omitted", async () => {
  const t = convexTest({ schema, modules });
  const hardwareId = "112233445566";
  const unitA = await t.mutation(api.units.create, { name: "Loft A", building: "Haus", city: "Berlin" });
  const unitB = await t.mutation(api.units.create, { name: "Loft B", building: "Haus", city: "Wien" });

  const sensorId = await t.mutation(api.sensors.foundNearby, {
    hardwareId,
    lanTemperatureC: 21.5,
    unitExternalId: unitA.externalId,
  });
  expect((await t.query(api.sensors.list, {}))[0]?.unitExternalId).toBe(unitA.externalId);

  // Subsequent discovery without unitExternalId keeps the existing assignment.
  await t.mutation(api.sensors.foundNearby, { hardwareId, lanTemperatureC: 22.0 });
  expect((await t.query(api.sensors.list, {}))[0]?.unitExternalId).toBe(unitA.externalId);

  // Explicit unitExternalId updates the assignment, and invalid units are rejected.
  await t.mutation(api.sensors.foundNearby, { hardwareId, unitExternalId: unitB.externalId });
  expect((await t.query(api.sensors.list, {}))[0]?.unitExternalId).toBe(unitB.externalId);
  await expect(
    t.mutation(api.sensors.foundNearby, { hardwareId, unitExternalId: "unt-missing" }),
  ).rejects.toThrow("Wohnung");
  expect(sensorId).toBeDefined();
});
