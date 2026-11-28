import { Bonjour } from "bonjour-service";
import { execFile } from "node:child_process";
import { lookup } from "node:dns/promises";
import { BlockList, isIPv4 } from "node:net";
import { networkInterfaces } from "node:os";
import { promisify } from "node:util";

export interface NearbySensor {
  hardwareId: string;
  fingerprint?: string;
  lanTemperatureC?: number;
  lanHumidityPct?: number;
  lanRssi?: number;
  observedAt?: number;
}

const exec = promisify(execFile);
const macPattern = /\b((?:[\da-f]{1,2}:){5}[\da-f]{1,2})\b/i;
function onLink(ip: string) {
  if (!isIPv4(ip) || /^(127|0|2(?:2[4-9]|[3-5]\d))\./.test(ip)) return false;
  return Object.values(networkInterfaces()).flat().some(n => {
    if (!n || n.internal || n.family !== "IPv4" || !n.cidr || n.address === ip) return false;
    const range = new BlockList();
    range.addSubnet(n.address, Number(n.cidr.split("/")[1]), "ipv4");
    return range.check(ip, "ipv4");
  });
}

async function jsonAt(ip: string, path: string) {
  const response = await fetch(`http://${ip}${path}`, { signal: AbortSignal.timeout(2200), redirect: "error" });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return null;
  const reader = response.body!.getReader();
  let text = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
      if (text.length > 2048) return null;
    }
    return JSON.parse(text + decoder.decode());
  } finally { await reader.cancel(); }
}

async function legacyMac(ip: string) {
  const args = process.platform === "win32" ? ["-a", ip] : ["-n", ip];
  const { stdout } = await exec("arp", args, { timeout: 1500 });
  const row = stdout.split("\n").find(s => s.includes(ip));
  const match = row?.replaceAll("-", ":").match(macPattern);
  return match?.[1]?.split(":").map(b => b.toLowerCase().padStart(2, "0")).join("");
}

async function inspect(ip: string, legacy: boolean, target?: string): Promise<NearbySensor | undefined> {
  if (!onLink(ip)) return;
  const live = await jsonAt(ip, "/api/live");
  const observedAt = Date.now();
  if (!live || !Number.isFinite(live.rssi_dbm) || !("temperature_c" in live) || !("humidity_pct" in live)) return;
  let hardwareId: string | undefined;
  let fingerprint: string | undefined;
  if (legacy) {
    hardwareId = await legacyMac(ip);
  } else {
    const identity = await jsonAt(ip, "/api/identity");
    if (identity?.protocol !== "arbio-sensor/1" || !/^[0-9a-f]{64}$/.test(identity.fingerprint ?? "")) return;
    hardwareId = identity.hardwareId;
    fingerprint = identity.fingerprint;
  }
  if (!hardwareId || !/^[0-9a-f]{12}$/.test(hardwareId)) return;
  const raw = "temperature_raw_c" in live ? live.temperature_raw_c : live.temperature_c;
  return { hardwareId, fingerprint, lanRssi: live.rssi_dbm,
    ...(hardwareId === target ? { observedAt } : {}),
    lanTemperatureC: Number.isFinite(raw) ? raw : undefined,
    lanHumidityPct: Number.isFinite(live.humidity_pct) ? live.humidity_pct : undefined };
}

/** Use the sensor's known hostname as well as Bonjour service announcements. */
export async function discoverNearby(target?: string): Promise<NearbySensor[]> {
  if (target && !/^[0-9a-f]{12}$/.test(target)) return [];
  const dns = new Bonjour();
  const candidates = new Map<string, Promise<NearbySensor | undefined>>();
  let active = true;
  let finish: () => void;
  const done = new Promise<void>(resolve => { finish = resolve; });
  function add(ip: string, legacy: boolean) {
    if (!active) return;
    const key = ip + (legacy ? ":legacy" : ":v1");
    if (candidates.has(key)) return;
    const reading = inspect(ip, legacy, target).catch(() => undefined);
    candidates.set(key, reading);
    if (target) void reading.then(hit => { if (hit?.hardwareId === target && hit.fingerprint) finish(); });
  }
  const browser = dns.find({ type: "arbio-sensor", protocol: "tcp" }, s => {
    if (s.port !== 80) return;
    if (target && s.host.toLowerCase().replace(/\.$/, "") !== `arbio-${target.slice(-6)}.local`) return;
    for (const ip of s.addresses ?? []) add(ip, false);
  });
  const old = dns.find({ type: "http", protocol: "tcp" }, s => {
    if (s.port === 80 && s.host.toLowerCase().replace(/\.$/, "") === "arbio-test.local")
      for (const ip of s.addresses ?? []) add(ip, true);
  });
  function resolveHost(name: string, legacy = false) {
    void lookup(name, { family: 4 }).then(r => add(r.address, legacy)).catch(() => {});
  }
  if (target) resolveHost(`arbio-${target.slice(-6)}.local`);
  // The firmware sets this DHCP hostname before joining Wi-Fi.
  resolveHost("arbio-test");
  resolveHost("arbio-test.local", true);
  const timeout = setTimeout(() => finish(), 4000);
  try { await done; }
  finally { clearTimeout(timeout); active = false; browser.stop(); old.stop(); dns.destroy(); }
  const devices = new Map<string, NearbySensor>();
  for (const hit of await Promise.all(candidates.values())) {
    if (hit && (!target || hit.hardwareId === target) && (!devices.has(hit.hardwareId) || hit.fingerprint)) devices.set(hit.hardwareId, hit);
  }
  return [...devices.values()];
}
