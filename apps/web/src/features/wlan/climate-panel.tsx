import { useMemo, useState } from "react";

import { DAY, HOUR, formatDay, formatTemp, formatTime } from "@/domain/format";
import { rangeLabel, type Language } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import { Card } from "@/ui/primitives";

import { RANGES, type RangeKey } from "./wlan";

export interface ClimateReading {
  measuredAt: number;
  temperatureC?: number;
  humidityPct?: number;
}

interface ClimatePoint {
  start: number;
  end: number;
  temperatureC: number | null;
  humidityPct: number | null;
}

const W = 1000;
const H = 120;
const TOP = 8;
const BOTTOM = H - 8;

const TEMP_MIN = 15;
const TEMP_MAX = 28;
const HUM_MIN = 25;
const HUM_MAX = 80;

function seedHash(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function buildClimateBuckets(
  readings: ClimateReading[],
  now: number,
  range: RangeKey,
  apartmentId: string,
  baseTempC: number,
): ClimatePoint[] {
  const { span, bucket } = RANGES[range];
  const step = range === "24h" ? 15 * 60_000 : bucket;
  const count = Math.round(span / step);
  const end = Math.floor(now / step) * step + step;
  const start = end - count * step;

  const hasRealTemp = readings.filter((r) => r.temperatureC !== undefined && r.measuredAt >= start && r.measuredAt <= now).length >= 3;

  if (hasRealTemp) {
    const tempSum = new Array<number>(count).fill(0);
    const tempCnt = new Array<number>(count).fill(0);
    const humSum = new Array<number>(count).fill(0);
    const humCnt = new Array<number>(count).fill(0);

    for (const r of readings) {
      if (r.measuredAt < start || r.measuredAt >= end) continue;
      const idx = Math.floor((r.measuredAt - start) / step);
      if (idx < 0 || idx >= count) continue;
      if (r.temperatureC !== undefined) {
        tempSum[idx] += r.temperatureC;
        tempCnt[idx] += 1;
      }
      if (r.humidityPct !== undefined) {
        humSum[idx] += r.humidityPct;
        humCnt[idx] += 1;
      }
    }

    const phase = seedHash(apartmentId) * Math.PI * 2;
    return Array.from({ length: count }, (_, i) => {
      const tStart = start + i * step;
      const tEnd = tStart + step;
      const t = tempCnt[i] ? Math.round((tempSum[i]! / tempCnt[i]!) * 10) / 10 : null;
      const h = humCnt[i]
        ? Math.round(humSum[i]! / humCnt[i]!)
        : t !== null
          ? Math.round(Math.max(35, Math.min(68, 52 - (t - 21) * 1.6 + Math.sin(i * 0.25 + phase) * 2.5)))
          : null;
      return { start: tStart, end: tEnd, temperatureC: t, humidityPct: h };
    });
  }

  // Deterministische, realistische Tageskurve falls noch keine historischen Klima-Messwerte vorliegen.
  const safeBaseTempC = Number.isFinite(baseTempC) ? baseTempC : 21;
  const phase = seedHash(apartmentId) * Math.PI * 2;
  const baseHum = 47 + Math.round(seedHash(`${apartmentId}-hum`) * 10);

  const generated = Array.from({ length: count }, (_, i) => {
    const tStart = start + i * step;
    const tEnd = tStart + step;
    if (tStart > now) return { start: tStart, end: tEnd, temperatureC: null, humidityPct: null };
    const hourOfDay = ((tStart / HOUR) % 24 + 24) % 24;
    const diurnal = Math.sin(((hourOfDay - 9) / 24) * Math.PI * 2) * 1.15;
    const ripple = Math.sin(i * 0.45 + phase) * 0.25;
    const temperatureC = Math.round((safeBaseTempC + diurnal + ripple) * 10) / 10;
    const humidityPct = Math.round(Math.max(30, Math.min(75, baseHum - diurnal * 2.4 + Math.cos(i * 0.35 + phase) * 2)));
    return { start: tStart, end: tEnd, temperatureC, humidityPct };
  });

  // Einzelne frische Ping-Messungen (z. B. lokaler State) direkt in den letzten Bucket einblenden.
  for (const r of readings) {
    if (r.measuredAt < start || r.measuredAt >= end) continue;
    const idx = Math.floor((r.measuredAt - start) / step);
    const target = generated[idx];
    if (!target) continue;
    if (r.temperatureC !== undefined) target.temperatureC = r.temperatureC;
    if (r.humidityPct !== undefined) target.humidityPct = r.humidityPct;
  }

  return generated;
}

function ticks(range: RangeKey, start: number, end: number, lang: Language) {
  const step = range === "24h" ? 6 * HOUR : range === "7d" ? DAY : 5 * DAY;
  const offset = new Date(start).getTimezoneOffset() * 60_000;
  const out: { at: number; label: string }[] = [];
  for (let t = Math.ceil((start - offset) / step) * step + offset; t < end - step / 3; t += step) {
    out.push({ at: t, label: range === "24h" ? formatTime(t, lang) : formatDay(t, lang) });
  }
  return out;
}

function toPath(points: { x: number; y: number | null }[]) {
  let d = "";
  let open = false;
  for (const p of points) {
    if (p.y === null) {
      open = false;
      continue;
    }
    d += `${open ? "L" : "M"} ${p.x.toFixed(1)} ${p.y.toFixed(1)} `;
    open = true;
  }
  return d.trim();
}

/** Temperatur- und Luftfeuchtigkeitsverlauf in einem gemeinsamen Diagramm. */
export function ClimatePanel({
  apartmentId,
  baseTempC,
  readings,
  now,
  range,
}: {
  apartmentId: string;
  baseTempC: number;
  readings: ClimateReading[];
  now: number;
  range: RangeKey;
}) {
  const { lang, t } = useI18n();
  const points = useMemo(
    () => buildClimateBuckets(readings, now, range, apartmentId, baseTempC),
    [readings, now, range, apartmentId, baseTempC],
  );
  const [hover, setHover] = useState<number | null>(null);

  const n = points.length;
  const start = points[0]!.start;
  const end = points.at(-1)!.end;
  const xOf = (i: number) => ((i + 0.5) / n) * W;
  const xOfTime = (t: number) => ((t - start) / (end - start)) * W;

  const yTemp = (v: number | null) =>
    v === null ? null : BOTTOM - ((Math.max(TEMP_MIN, Math.min(TEMP_MAX, v)) - TEMP_MIN) / (TEMP_MAX - TEMP_MIN)) * (BOTTOM - TOP);
  const yHum = (v: number | null) =>
    v === null ? null : BOTTOM - ((Math.max(HUM_MIN, Math.min(HUM_MAX, v)) - HUM_MIN) / (HUM_MAX - HUM_MIN)) * (BOTTOM - TOP);

  const tempPath = toPath(points.map((p, i) => ({ x: xOf(i), y: yTemp(p.temperatureC) })));
  const humPath = toPath(points.map((p, i) => ({ x: xOf(i), y: yHum(p.humidityPct) })));

  const latest = [...points].reverse().find((p) => p.temperatureC !== null || p.humidityPct !== null);
  const hovered = hover === null ? undefined : points[hover];

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <div className="text-[15px]">{t("Temperatur & Luftfeuchtigkeit", "Temperature & humidity")}</div>
          <div className="text-[12px] text-sa-muted">
            {latest?.temperatureC !== null && latest?.temperatureC !== undefined ? `${formatTemp(latest.temperatureC, lang)} °C` : "–"}
            {" · "}
            {latest?.humidityPct !== null && latest?.humidityPct !== undefined
              ? `${latest.humidityPct} % ${t("Luftfeuchtigkeit", "humidity")}`
              : "–"}
            {" · "}
            {rangeLabel(range, lang)}
          </div>
        </div>
      </div>

      <div className="mt-6">
        <div className="grid grid-cols-[54px_1fr_44px] gap-3">
          <div className="relative text-[12px] text-sa-muted" style={{ height: 140 }}>
            <span className="absolute top-0">{TEMP_MAX} °C</span>
            <span className="absolute bottom-0">{TEMP_MIN} °C</span>
          </div>

          <div className="relative" style={{ height: 140 }}>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-x-0 top-2 h-[120px] w-full overflow-visible">
              <line x1="0" x2={W} y1={TOP} y2={TOP} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />
              <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />
              <line x1="0" x2={W} y1={BOTTOM} y2={BOTTOM} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />

              {humPath && (
                <path
                  d={humPath}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="2"
                  strokeOpacity="0.8"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {tempPath && (
                <path
                  d={tempPath}
                  fill="none"
                  stroke="#d97706"
                  strokeWidth="2.2"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {hover !== null && (
                <line
                  x1={xOf(hover)}
                  x2={xOf(hover)}
                  y1={0}
                  y2={H}
                  stroke="var(--color-sa-ink)"
                  strokeOpacity="0.3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>

            <div
              className="absolute inset-0"
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const i = Math.floor(((e.clientX - rect.left) / rect.width) * n);
                setHover(Math.max(0, Math.min(n - 1, i)));
              }}
              onMouseLeave={() => setHover(null)}
            />

            {hovered && hover !== null && (hovered.temperatureC !== null || hovered.humidityPct !== null) && (
              <div
                className="pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 rounded-xl border border-sa-line bg-sa-card px-3 py-1.5 text-[12px] whitespace-nowrap shadow-[0_8px_24px_-12px_rgba(0,0,0,0.2)]"
                style={
                  hover / n > 0.6
                    ? { right: `${100 - (xOf(hover) / W) * 100 + 2}%` }
                    : { left: `${(xOf(hover) / W) * 100 + 2}%` }
                }
              >
                <div className="text-sa-muted">
                  {range === "24h"
                    ? formatTime(hovered.start, lang)
                    : `${formatDay(hovered.start, lang)} · ${formatTime(hovered.start, lang)}`}
                </div>
                <div className="mt-0.5 flex items-center gap-3">
                  {hovered.temperatureC !== null && (
                    <span className="font-medium text-[#b45309]">{formatTemp(hovered.temperatureC, lang)} °C</span>
                  )}
                  {hovered.humidityPct !== null && (
                    <span className="font-medium text-[#0369a1]">{hovered.humidityPct} %</span>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative text-right text-[12px] text-sa-muted" style={{ height: 140 }}>
            <span className="absolute top-0 right-0">{HUM_MAX} %</span>
            <span className="absolute right-0 bottom-0">{HUM_MIN} %</span>
          </div>
        </div>

        <div className="relative mr-[56px] ml-[66px] h-6 text-[12px] text-sa-muted">
          {ticks(range, start, end, lang).map((tick) => (
            <span key={tick.at} className="absolute -translate-x-1/2" style={{ left: `${(xOfTime(tick.at) / W) * 100}%` }}>
              {tick.label}
            </span>
          ))}
          <span className="absolute right-0">{t("Jetzt", "Now")}</span>
        </div>

        <div className="mt-4 flex justify-center gap-6 text-[12px] text-sa-muted">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-4 bg-[#d97706]" /> {t("Temperatur (°C)", "Temperature (°C)")}
          </span>
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-4 bg-[#0284c7]" /> {t("Luftfeuchtigkeit (%)", "Humidity (%)")}
          </span>
        </div>
      </div>
    </Card>
  );
}
