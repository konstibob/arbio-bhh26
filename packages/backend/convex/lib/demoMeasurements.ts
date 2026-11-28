/**
 * Erfundene Messhistorie für die Demo. Das Arbio-Datenpaket enthält keine
 * Sensordaten. Alle Zeiten sind relativ zum Seed-Zeitpunkt.
 */
import { DAY, HOUR, MINUTE } from "./time";

/** Laut WLAN-Workflow misst der ESP alle 3 Minuten. */
export const MEASUREMENT_INTERVAL = 3 * MINUTE;
/** Two days cover the current demo incidents without generating a month of raw data. */
export const HISTORY = 2 * DAY;

/** Beginn und Ende als Abstand zu „jetzt“ (from > to). */
type Episode =
  | { kind: "fail" | "gap"; from: number; to: number }
  | { kind: "flaky"; from: number; to: number; failRate: number }
  /** Messungen gepuffert und erst nach `to` übertragen. */
  | { kind: "late"; from: number; to: number }
  /** Raumtemperatur fällt auf `targetC` (z. B. Heizungsausfall). */
  | { kind: "cold"; from: number; to: number; targetC: number };

export interface DemoDevice {
  unitExternalId: string;
  hardwareId: string;
  baseTemperatureC: number;
  /** Abstand zu „jetzt“, ab dem das Gerät misst. */
  startedAgo: number;
  episodes: Episode[];
}

export const DEMO_DEVICES: DemoDevice[] = [
  {
    // Lindenhof Loft 31: S01, Gastherme F.28 seit der Nacht, 15 °C in der Wohnung.
    unitExternalId: "unt-a80ad179fd0b",
    hardwareId: "esp-l31",
    baseTemperatureC: 21.4,
    startedAgo: 45 * DAY,
    episodes: [
      { kind: "gap", from: 20 * DAY + 5 * HOUR, to: 20 * DAY },
      { kind: "fail", from: 12 * DAY + 40 * MINUTE, to: 12 * DAY },
      { kind: "late", from: 7 * DAY + 2 * HOUR, to: 7 * DAY },
      { kind: "fail", from: 4 * DAY + 3 * HOUR, to: 4 * DAY + HOUR },
      { kind: "cold", from: 10 * HOUR, to: 0, targetC: 15 },
    ],
  },
  {
    // Kanalblick Work and Stay: S09. Router am 15.11. getauscht, heute Glasfaserstörung.
    unitExternalId: "unt-467bd4d4d64f",
    hardwareId: "esp-kws",
    baseTemperatureC: 22.0,
    startedAgo: 45 * DAY,
    episodes: [
      { kind: "flaky", from: 16 * DAY, to: 13 * DAY, failRate: 0.3 },
      { kind: "flaky", from: 2 * DAY + 3 * HOUR, to: 2 * DAY + HOUR, failRate: 0.2 },
      { kind: "fail", from: 95 * MINUTE, to: 0 },
    ],
  },
  {
    unitExternalId: "unt-cab3955b7c25",
    hardwareId: "esp-sbs",
    baseTemperatureC: 20.8,
    startedAgo: 45 * DAY,
    episodes: [{ kind: "flaky", from: 26 * HOUR, to: 20 * HOUR, failRate: 0.35 }],
  },
  { unitExternalId: "unt-04d1cfc2733a", hardwareId: "esp-l11", baseTemperatureC: 20.1, startedAgo: 45 * DAY, episodes: [] },
  {
    unitExternalId: "unt-6afae923ccc8",
    hardwareId: "esp-l21",
    baseTemperatureC: 21.9,
    startedAgo: 45 * DAY,
    episodes: [{ kind: "fail", from: 29 * HOUR, to: 28 * HOUR + 20 * MINUTE }],
  },
  { unitExternalId: "unt-f781c5368a2e", hardwareId: "esp-l02", baseTemperatureC: 22.3, startedAgo: 45 * DAY, episodes: [] },
  // Erst vor 9 Tagen eingebaut: Verlauf beginnt dort.
  { unitExternalId: "unt-01c572fed84c", hardwareId: "esp-kbl", baseTemperatureC: 19.6, startedAgo: 9 * DAY, episodes: [] },
  {
    // Leer stehend, Sensor seit 3 Tagen ohne Strom.
    unitExternalId: "unt-a3bd2dc97b50",
    hardwareId: "esp-hc3",
    baseTemperatureC: 17.2,
    startedAgo: 45 * DAY,
    episodes: [{ kind: "gap", from: 3 * DAY, to: -HOUR }],
  },
  { unitExternalId: "unt-7c8c5824772c", hardwareId: "esp-hf7", baseTemperatureC: 21.0, startedAgo: 45 * DAY, episodes: [] },
  {
    unitExternalId: "unt-f7264edf7620",
    hardwareId: "esp-hph",
    baseTemperatureC: 22.6,
    startedAgo: 45 * DAY,
    episodes: [{ kind: "gap", from: 4 * DAY + 6 * HOUR, to: 4 * DAY + 2 * HOUR }],
  },
];

export interface GeneratedMeasurement {
  measuredAt: number;
  receivedAt: number;
  internetOk: boolean;
  temperatureC: number;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function temperatureAt(device: DemoDevice, at: number, now: number, noise: number) {
  // Tagesgang: nachmittags am wärmsten.
  const hourOfDay = ((at / HOUR) % 24 + 24) % 24;
  let t = device.baseTemperatureC + 0.8 * Math.sin(((hourOfDay - 9) / 24) * 2 * Math.PI) + noise;
  for (const e of device.episodes) {
    if (e.kind !== "cold") continue;
    const from = now - e.from;
    if (at < from) continue;
    // Innerhalb von ~4 Std. auf Zieltemperatur abkühlen.
    const progress = Math.min(1, (at - from) / (4 * HOUR));
    t = t + (e.targetC - t) * progress;
  }
  return Math.round(t * 10) / 10;
}

export function generateMeasurements(device: DemoDevice, now: number): GeneratedMeasurement[] {
  const rand = mulberry32(hash(device.hardwareId));
  const out: GeneratedMeasurement[] = [];
  const startedAt = now - device.startedAgo;
  const first = Math.max(startedAt, now - HISTORY);
  const start = Math.ceil(first / MEASUREMENT_INTERVAL) * MEASUREMENT_INTERVAL;

  for (let slot = start; slot <= now; slot += MEASUREMENT_INTERVAL) {
    const active = device.episodes.filter((e) => slot >= now - e.from && slot < now - e.to);
    if (active.some((e) => e.kind === "gap")) continue;

    const measuredAt = slot + Math.floor(rand() * 15_000);
    if (measuredAt > now) break;
    let internetOk = true;
    for (const e of active) {
      if (e.kind === "fail") internetOk = false;
      if (e.kind === "flaky" && rand() < e.failRate) internetOk = false;
    }
    const late = active.find((e) => e.kind === "late");
    const receivedAt = late
      ? now - late.to + 5 * MINUTE + (measuredAt - (now - late.from)) / 100
      : measuredAt + 2_000 + Math.floor(rand() * 18_000);

    out.push({
      measuredAt,
      receivedAt: Math.min(receivedAt, now),
      internetOk,
      temperatureC: temperatureAt(device, measuredAt, now, (rand() - 0.5) * 0.4),
    });
  }
  return out;
}
