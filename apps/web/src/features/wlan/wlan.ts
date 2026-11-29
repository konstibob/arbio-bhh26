import { DAY, HOUR, MINUTE } from "@/domain/format";
import type { Apartment, Measurement, SlotState, WlanStatus } from "@/domain/types";

/** Laut WLAN-Workflow misst der ESP alle 3 Minuten. */
export const MEASUREMENT_INTERVAL = 3 * MINUTE;
/** 9 Minuten ohne Heartbeat → Bewertung nötig (drei verpasste Intervalle). */
export const HEARTBEAT_TIMEOUT = 9 * MINUTE;

export type RangeKey = "24h" | "7d" | "30d";

export const RANGES: Record<RangeKey, { label: string; span: number; bucket: number; bucketLabel: string }> = {
  "24h": { label: "24 Std.", span: DAY, bucket: MEASUREMENT_INTERVAL, bucketLabel: "je Messung" },
  "7d": { label: "7 Tage", span: 7 * DAY, bucket: HOUR, bucketLabel: "je Stunde" },
  "30d": { label: "30 Tage", span: 30 * DAY, bucket: 6 * HOUR, bucketLabel: "je 6 Std." },
};

export interface Bucket {
  start: number;
  end: number;
  ok: number;
  failed: number;
  /** Erwartete Messungen in diesem Zeitfenster (für den Grauanteil). */
  expected: number;
  /** Nur für die 3-Minuten-Auflösung eindeutig: ok / fail / unknown. */
  state: SlotState;
}

/** Nur Messungen, die zum Zeitpunkt `now` schon empfangen wurden. */
export function receivedBy(measurements: Measurement[], now: number) {
  return measurements.filter((m) => m.receivedAt <= now && m.measuredAt <= now);
}

export function bucketize(measurements: Measurement[], now: number, range: RangeKey): Bucket[] {
  return bucketizeSpan(measurements, now, RANGES[range].span, RANGES[range].bucket);
}

export function bucketizeSpan(measurements: Measurement[], now: number, span: number, bucket: number): Bucket[] {
  const count = Math.round(span / bucket);
  const end = Math.floor(now / bucket) * bucket + bucket;
  const start = end - count * bucket;
  const expectedPerBucket = bucket / MEASUREMENT_INTERVAL;

  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => ({
    start: start + i * bucket,
    end: start + (i + 1) * bucket,
    ok: 0,
    failed: 0,
    expected: expectedPerBucket,
    state: "unknown",
  }));

  for (const m of measurements) {
    if (m.measuredAt < start || m.measuredAt >= end) continue;
    const b = buckets[Math.floor((m.measuredAt - start) / bucket)];
    if (!b) continue;
    if (m.internetOk) b.ok++;
    else b.failed++;
  }

  for (const b of buckets) {
    // Letztes Fenster liegt teilweise in der Zukunft: nur die bisher möglichen Messungen erwarten.
    if (b.end > now) b.expected = Math.max(1, Math.floor((now - b.start) / MEASUREMENT_INTERVAL) + 1);
    b.state = b.failed > 0 ? "fail" : b.ok > 0 ? "ok" : "unknown";
  }
  return buckets;
}

/** Anzahl zusammenhängender Störungsphasen. Lücken unterbrechen eine Störung nicht und beenden sie nicht. */
export function countOutages(buckets: Bucket[]) {
  let outages = 0;
  let inOutage = false;
  for (const b of buckets) {
    if (b.state === "fail") {
      if (!inOutage) outages++;
      inOutage = true;
    } else if (b.state === "ok") {
      inOutage = false;
    }
  }
  return outages;
}

export function latestMeasurement(measurements: Measurement[]) {
  let latest: Measurement | undefined;
  for (const m of measurements) if (!latest || m.measuredAt > latest.measuredAt) latest = m;
  return latest;
}

export function isEspOnline(measurements: Measurement[], now: number, heartbeatTimeoutMs = HEARTBEAT_TIMEOUT) {
  const last = latestMeasurement(measurements);
  return !!last && now - last.heartbeatAt <= heartbeatTimeoutMs;
}

/**
 * Aktueller WLAN-Zustand. Fehlender Heartbeat ist kein Beweis für einen
 * Internetausfall → eigener Zustand "kein_signal" statt "gestört".
 */
export function wlanStatus(
  apartment: Apartment,
  measurements: Measurement[],
  now: number,
  heartbeatTimeoutMs = HEARTBEAT_TIMEOUT,
): WlanStatus {
  if (!apartment.monitoringActive) return "inaktiv";
  if (!isEspOnline(measurements, now, heartbeatTimeoutMs)) return "kein_signal";
  const recent = measurements
    .filter((m) => now - m.measuredAt <= 30 * MINUTE)
    .sort((a, b) => b.measuredAt - a.measuredAt);
  if (recent[0] && !recent[0].internetOk) return "gestoert";
  if (recent.some((m) => !m.internetOk)) return "instabil";
  return "online";
}

export function measurementsToCsv(measurements: Measurement[]) {
  const header = "apartment_id,device_id,measured_at,received_at,internet_ok,heartbeat_at";
  const rows = measurements.map((m) =>
    [
      m.apartmentId,
      m.deviceId,
      new Date(m.measuredAt).toISOString(),
      new Date(m.receivedAt).toISOString(),
      m.internetOk,
      new Date(m.heartbeatAt).toISOString(),
    ].join(","),
  );
  return [header, ...rows].join("\n");
}
