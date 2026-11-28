// Run this network fixture in isolation: bun test scripts/lan-discovery.test.ts
import { afterAll, expect, mock, test } from "bun:test";

const target = "aca704c1ed30";
const ip = "192.0.2.23";
let reportedId = target;
const lookup = mock(async (name: string) => {
  if (name === "arbio-c1ed30.local") return { address: ip, family: 4 };
  throw Error("host unknown");
});
mock.module("node:dns/promises", () => ({ lookup }));
mock.module("node:os", () => ({ networkInterfaces: () => ({
  test: [{ family: "IPv4", internal: false, address: "192.0.2.1", cidr: "192.0.2.1/24" }],
}) }));
// No multicast announcements: only the OS resolver knows this device.
mock.module("bonjour-service", () => ({ Bonjour: class {
  find() { return { stop() {} }; }
  destroy() {}
} }));
const originalFetch = globalThis.fetch;
globalThis.fetch = Object.assign(async (input: RequestInfo | URL) => {
  const url = new URL(String(input));
  if (url.hostname !== ip) throw Error("unexpected host");
  return Response.json(url.pathname === "/api/live"
    ? { rssi_dbm: -52, temperature_c: 20, temperature_raw_c: 25, humidity_pct: 50 }
    : { protocol: "arbio-sensor/1", hardwareId: reportedId, fingerprint: "ab".repeat(32) });
}, originalFetch);
afterAll(() => { globalThis.fetch = originalFetch; mock.restore(); });

const { discoverNearby } = await import("./lan-discovery");
test("a targeted read reaches the verified sensor even without a Bonjour advertisement", async () => {
  const start = Date.now();
  const hits = await discoverNearby(target);
  expect(hits).toMatchObject([{ hardwareId: target, lanTemperatureC: 25, lanRssi: -52 }]);
  expect(hits[0]!.observedAt).toBeGreaterThanOrEqual(start);
  expect(hits[0]!.observedAt).toBeLessThanOrEqual(Date.now());
}, 8000);
test("an address reused by a different sensor cannot satisfy the request", async () => {
  reportedId = "000000c1ed30";
  expect(await discoverNearby(target)).toEqual([]);
}, 8000);
