/**
 * Liest das JSON, das ein Gerät an `/sensors/<key>` schickt. Bewusst nachsichtig,
 * damit die Firmware einfach bleibt:
 *
 *   { "internetOk": true, "temperatureC": 21.4 }                  eine Messung
 *   [{ ... }, { ... }]                                            gepufferte Messungen
 *   { "readings": [{ ... }] }                                     dasselbe, als Objekt
 *
 * `measuredAt` ist optional (Unix-Sekunden, Unix-ms oder ISO-String). Fehlt sie
 * oder ist die Uhr des Geräts offensichtlich falsch, gilt die Empfangszeit.
 * Unbekannte Felder mit Zahl, Boolean oder Text landen in `extra`.
 */

export const MAX_READINGS = 500;
const MAX_EXTRA_FIELDS = 20;
const MAX_TEXT = 200;
/** Davor hat das Gerät keine echte Uhrzeit (z. B. `millis()` statt NTP). */
const EARLIEST_VALID = Date.UTC(2020, 0, 1);
const MAX_CLOCK_AHEAD = 5 * 60_000;
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export type Extra = Record<string, number | boolean | string>;

export interface ParsedReading {
  measuredAt: number;
  /** false, wenn das Gerät keine brauchbare Zeit geschickt hat. */
  hasDeviceTime: boolean;
  internetOk?: boolean;
  temperatureC?: number;
  extra?: Extra;
}

export type ParseResult = { ok: true; readings: ParsedReading[] } | { ok: false; error: string };

function parseTime(value: unknown): number | undefined | "invalid" {
  if (value === undefined || value === null) return undefined;
  const ms = typeof value === "number" ? (value < 1e11 ? value * 1000 : value) : typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : "invalid";
}

function parseReading(raw: unknown, index: number, receivedAt: number): ParsedReading | string {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return `Messung ${index}: muss ein JSON-Objekt sein`;
  const { measuredAt, internetOk, temperatureC, ...rest } = raw as Record<string, unknown>;

  const time = parseTime(measuredAt);
  if (time === "invalid") return `Messung ${index}: measuredAt ist keine gültige Zeit`;
  const hasDeviceTime = time !== undefined && time >= EARLIEST_VALID && time <= receivedAt + MAX_CLOCK_AHEAD;

  const reading: ParsedReading = { measuredAt: hasDeviceTime ? time : receivedAt, hasDeviceTime };

  if (internetOk !== undefined) {
    if (typeof internetOk === "boolean") reading.internetOk = internetOk;
    else if (internetOk === 0 || internetOk === 1) reading.internetOk = internetOk === 1;
    else return `Messung ${index}: internetOk muss true/false (oder 1/0) sein`;
  }
  if (temperatureC !== undefined) {
    if (typeof temperatureC !== "number" || !Number.isFinite(temperatureC)) return `Messung ${index}: temperatureC muss eine Zahl sein`;
    reading.temperatureC = temperatureC;
  }

  const extra: Extra = {};
  for (const [key, value] of Object.entries(rest)) {
    if (Object.keys(extra).length >= MAX_EXTRA_FIELDS || !FIELD_NAME.test(key)) continue;
    if (typeof value === "number" && Number.isFinite(value)) extra[key] = value;
    else if (typeof value === "boolean") extra[key] = value;
    else if (typeof value === "string") extra[key] = value.slice(0, MAX_TEXT);
  }
  if (Object.keys(extra).length > 0) reading.extra = extra;
  return reading;
}

export function parseSensorPayload(body: unknown, receivedAt: number): ParseResult {
  const list =
    Array.isArray(body) ? body
    : typeof body === "object" && body !== null && Array.isArray((body as { readings?: unknown }).readings)
      ? (body as { readings: unknown[] }).readings
      : [body];
  if (list.length === 0) return { ok: false, error: "Keine Messungen im Body" };
  if (list.length > MAX_READINGS) return { ok: false, error: `Höchstens ${MAX_READINGS} Messungen pro Anfrage` };

  const readings: ParsedReading[] = [];
  for (const [i, raw] of list.entries()) {
    const reading = parseReading(raw, i, receivedAt);
    if (typeof reading === "string") return { ok: false, error: reading };
    readings.push(reading);
  }
  return { ok: true, readings };
}
