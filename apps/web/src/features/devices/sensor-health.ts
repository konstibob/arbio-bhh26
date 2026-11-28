import type { FunctionReturnType } from "convex/server";
import type { api } from "@my-better-t-app/backend/convex/_generated/api";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";

type Sensor = FunctionReturnType<typeof api.sensors.list>[number];
export type Wifi = "good" | "weak" | "off" | "unknown";

export interface SensorHealth {
  sending: boolean;
  wifi: Wifi;
  temperature?: number;
  humidity?: number;
  rssi?: number;
}

export function temperatureBand(c: number) {
  if (c < 15) return "cold-alert";
  if (c < 18) return "cold";
  return c > 25 ? "hot" : "normal";
}

export function humidityDrops(pct: number) {
  return pct >= 70 ? 3 : pct >= 60 ? 2 : 1;
}

type Telemetry = Pick<Sensor, "lastSeenAt" | "hardwareId" | "discoveredAt" | "lanRssi" | "lanHumidityPct"> & {
  lanTemperatureC?: number;
  latest: Pick<NonNullable<Sensor["latest"]>, "measuredAt" | "internetOk" | "extra"> & { temperatureC?: number } | null;
};

export function sensorHealth(s: Telemetry, now: number): SensorHealth {
  const sample = s.latest;
  const lan = (s.discoveredAt ?? 0) > (sample?.measuredAt ?? 0);
  const seen = Math.max(s.discoveredAt ?? 0, s.lastSeenAt ?? 0);
  const measured = lan ? s.discoveredAt : sample?.measuredAt;
  const sending = seen > 0 && now - seen <= HEARTBEAT_TIMEOUT;
  if (!measured || now - measured > HEARTBEAT_TIMEOUT) return { sending, wifi: "unknown" };

  const rawRssi = lan ? s.lanRssi : sample?.extra?.rssi;
  const rssi = typeof rawRssi === "number" && rawRssi < 0 ? rawRssi : undefined;
  const rawHumidity = lan ? s.lanHumidityPct : sample?.extra?.humidityPct;
  const humidity = typeof rawHumidity === "number" && rawHumidity >= 0 && rawHumidity <= 100 ? rawHumidity : undefined;
  // The ESP records RSSI while associated, even when its external HTTPS probe fails.
  const disconnected = !lan && (sample?.extra?.wifiConnected === false ||
    (!!s.hardwareId && sample?.internetOk === false && rawRssi === undefined));
  const wifi = disconnected ? "off" : rssi === undefined ? "unknown" : rssi <= -70 ? "weak" : "good";
  return { sending, wifi, rssi, humidity, temperature: lan ? s.lanTemperatureC : sample?.temperatureC };
}

export function healthNeedsAttention(h: SensorHealth) {
  return !h.sending || h.wifi === "weak" || h.wifi === "off" ||
    (h.temperature !== undefined && temperatureBand(h.temperature) !== "normal") ||
    (h.humidity !== undefined && humidityDrops(h.humidity) === 3);
}
