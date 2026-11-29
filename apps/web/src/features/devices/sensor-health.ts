import type { FunctionReturnType } from "convex/server";
import type { api } from "@my-better-t-app/backend/convex/_generated/api";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";
import type { LiveThresholds } from "@/features/workflows/thresholds";

type Sensor = FunctionReturnType<typeof api.sensors.list>[number];
export type Wifi = "good" | "weak" | "off" | "unknown";

export interface SensorHealth {
  sending: boolean;
  wifi: Wifi;
  temperature?: number;
  humidity?: number;
  rssi?: number;
}

export function temperatureBand(
  c: number,
  t?: Pick<LiveThresholds, "coldAlertTempC" | "minTempStayC" | "hotAlertTempC">,
) {
  const coldAlert = t?.coldAlertTempC ?? 15;
  const cold = t?.minTempStayC ?? 18;
  const hot = t?.hotAlertTempC ?? 25;
  if (c < coldAlert) return "cold-alert";
  if (c < cold) return "cold";
  return c > hot ? "hot" : "normal";
}

export function humidityDrops(pct: number, t?: Pick<LiveThresholds, "humidityWarnPct" | "humidityAlertPct">) {
  const alert = t?.humidityAlertPct ?? 70;
  const warn = t?.humidityWarnPct ?? 60;
  return pct >= alert ? 3 : pct >= warn ? 2 : 1;
}

type Telemetry = Pick<Sensor, "lastSeenAt" | "hardwareId" | "discoveredAt" | "lanRssi" | "lanHumidityPct"> & {
  lanTemperatureC?: number;
  latest: Pick<NonNullable<Sensor["latest"]>, "measuredAt" | "internetOk" | "extra"> & { temperatureC?: number } | null;
};

export function sensorHealth(
  s: Telemetry,
  now: number,
  t?: Pick<LiveThresholds, "heartbeatTimeoutMs" | "weakRssiDbm">,
): SensorHealth {
  const timeout = t?.heartbeatTimeoutMs ?? HEARTBEAT_TIMEOUT;
  const weakRssi = t?.weakRssiDbm ?? -70;
  const sample = s.latest;
  const lan = (s.discoveredAt ?? 0) > (sample?.measuredAt ?? 0);
  const seen = Math.max(s.discoveredAt ?? 0, s.lastSeenAt ?? 0);
  const measured = lan ? s.discoveredAt : sample?.measuredAt;
  const sending = seen > 0 && now - seen <= timeout;
  if (!measured || now - measured > timeout) return { sending, wifi: "unknown" };

  const rawRssi = lan ? s.lanRssi : sample?.extra?.rssi;
  const rssi = typeof rawRssi === "number" && rawRssi < 0 ? rawRssi : undefined;
  const rawHumidity = lan ? s.lanHumidityPct : sample?.extra?.humidityPct;
  const humidity = typeof rawHumidity === "number" && rawHumidity >= 0 && rawHumidity <= 100 ? rawHumidity : undefined;
  // The ESP records RSSI while associated, even when its external HTTPS probe fails.
  const disconnected = !lan && (sample?.extra?.wifiConnected === false ||
    (!!s.hardwareId && sample?.internetOk === false && rawRssi === undefined));
  const wifi = disconnected ? "off" : rssi === undefined ? "unknown" : rssi <= weakRssi ? "weak" : "good";
  return { sending, wifi, rssi, humidity, temperature: lan ? s.lanTemperatureC : sample?.temperatureC };
}

export function healthNeedsAttention(h: SensorHealth, t?: LiveThresholds) {
  return !h.sending || h.wifi === "weak" || h.wifi === "off" ||
    (h.temperature !== undefined && temperatureBand(h.temperature, t) !== "normal") ||
    (h.humidity !== undefined && humidityDrops(h.humidity, t) === 3);
}
