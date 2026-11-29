import { useMemo, useState } from "react";

import { DAY, HOUR, formatDay, formatTime } from "@/domain/format";
import { rangeBucketLabel, type Language } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import type { Measurement, SlotState } from "@/domain/types";
import { bucketize, type Bucket, type RangeKey } from "@/features/wlan/wlan";

const W = 1000;
const H = 120;
const TOP = 6;
const BOTTOM = H - 6;

const COLORS = { ok: "var(--color-sa-green)", fail: "var(--color-sa-red)", unknown: "var(--color-sa-grey)" };

interface Run {
  state: SlotState;
  from: number;
  to: number;
}

function toRuns(buckets: Bucket[]): Run[] {
  const runs: Run[] = [];
  buckets.forEach((b, i) => {
    const last = runs.at(-1);
    if (last && last.state === b.state) last.to = i + 1;
    else runs.push({ state: b.state, from: i, to: i + 1 });
  });
  return runs;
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

export function WlanChart({ measurements, now, range }: { measurements: Measurement[]; now: number; range: RangeKey }) {
  const { lang, t } = useI18n();
  const buckets = useMemo(() => bucketize(measurements, now, range), [measurements, now, range]);
  const [hover, setHover] = useState<number | null>(null);

  const n = buckets.length;
  const start = buckets[0]!.start;
  const end = buckets.at(-1)!.end;
  const xOfTime = (t: number) => ((t - start) / (end - start)) * W;
  const xOf = (i: number) => (i / n) * W;
  const detailed = range === "24h";
  const lastKnown = detailed ? buckets.findLastIndex((b) => b.state !== "unknown") : -1;
  const hovered = hover === null ? undefined : buckets[hover];

  return (
    <div>
      <div className="grid grid-cols-[64px_1fr] gap-3">
        <div className="relative text-[12px] text-sa-muted" style={{ height: 140 }}>
          <span className="absolute top-0">{detailed ? "Online" : "100 %"}</span>
          <span className="absolute bottom-0">{detailed ? "Offline" : "0 %"}</span>
        </div>
        <div className="relative" style={{ height: 140 }}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-x-0 top-2 h-[120px] w-full overflow-visible">
            <defs>
              <linearGradient id="sa-ok" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--color-sa-green)" stopOpacity="0.18" />
                <stop offset="1" stopColor="var(--color-sa-green)" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="sa-fail" x1="0" x2="0" y1="1" y2="0">
                <stop offset="0" stopColor="var(--color-sa-red)" stopOpacity="0.28" />
                <stop offset="1" stopColor="var(--color-sa-red)" stopOpacity="0.06" />
              </linearGradient>
            </defs>
            <line x1="0" x2={W} y1={TOP} y2={TOP} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />
            <line x1="0" x2={W} y1={H / 2} y2={H / 2} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />
            <line x1="0" x2={W} y1={BOTTOM} y2={BOTTOM} stroke="var(--color-sa-line)" vectorEffect="non-scaling-stroke" />

            {detailed ? <StepLine buckets={buckets} xOf={xOf} /> : <StackedColumns buckets={buckets} xOf={xOf} />}

            {hover !== null && (
              <line
                x1={xOf(hover + 0.5)}
                x2={xOf(hover + 0.5)}
                y1={0}
                y2={H}
                stroke="var(--color-sa-ink)"
                strokeOpacity="0.35"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {lastKnown >= 0 && (
            <span
              className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
              style={{
                left: `${(xOf(lastKnown + 0.5) / W) * 100}%`,
                top: 8 + (buckets[lastKnown]!.state === "ok" ? TOP : BOTTOM),
                background: COLORS[buckets[lastKnown]!.state],
              }}
            />
          )}

          <div
            className="absolute inset-0"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const i = Math.floor(((e.clientX - rect.left) / rect.width) * n);
              setHover(Math.max(0, Math.min(n - 1, i)));
            }}
            onMouseLeave={() => setHover(null)}
          />

          {hovered && hover !== null && (
            <div
              className="pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 rounded-xl border border-sa-line bg-sa-card px-3 py-1.5 text-[13px] whitespace-nowrap shadow-[0_8px_24px_-12px_rgba(0,0,0,0.2)]"
              style={
                hover / n > 0.6
                  ? { right: `${100 - (xOf(hover) / W) * 100 + 1}%` }
                  : { left: `${(xOf(hover + 1) / W) * 100 + 1}%` }
              }
            >
              <BucketTooltip bucket={hovered} detailed={detailed} />
            </div>
          )}
        </div>
      </div>

      <div className="relative ml-[76px] h-6 text-[12px] text-sa-muted">
        {ticks(range, start, end, lang).map((tick) => (
          <span key={tick.at} className="absolute -translate-x-1/2" style={{ left: `${(xOfTime(tick.at) / W) * 100}%` }}>
            {tick.label}
          </span>
        ))}
        <span className="absolute right-0">{t("Jetzt", "Now")}</span>
      </div>

      <div className="mt-4 flex justify-center gap-6 text-[12px] text-sa-muted">
        <Legend color="bg-sa-green" label="Online" />
        <Legend color="bg-sa-red" label={t("Störung", "Outage")} />
        <span className="flex items-center gap-2">
          <span className="w-4 border-t-2 border-dashed border-sa-grey" /> {t("Kein Signal", "No signal")}
        </span>
        {!detailed && <span>{t("Anteil der Messungen", "Share of readings")} {rangeBucketLabel(range, lang)}</span>}
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`h-0.5 w-4 ${color}`} /> {label}
    </span>
  );
}

function BucketTooltip({ bucket, detailed }: { bucket: Bucket; detailed: boolean }) {
  const { lang, t } = useI18n();
  if (detailed) {
    const text =
      bucket.state === "ok"
        ? t("Test erfolgreich", "Test passed")
        : bucket.state === "fail"
          ? t("Test fehlgeschlagen", "Test failed")
          : t("Keine Messung", "No reading");
    return (
      <>
        {formatTime(bucket.start, lang)} · {text}
      </>
    );
  }
  const missing = Math.max(0, bucket.expected - bucket.ok - bucket.failed);
  return (
    <>
      <span className="text-sa-muted">
        {formatDay(bucket.start, lang)} {formatTime(bucket.start, lang)}–{formatTime(bucket.end, lang)}
      </span>
      <span className="ml-2">
        {bucket.ok} ok · <span className="text-sa-red">{bucket.failed} {t("Fehler", "failed")}</span> · {missing} {t("fehlend", "missing")}
      </span>
    </>
  );
}

/** 24 Std.: eine Stufe je Messung. Lücken bleiben grau gestrichelt, ohne erfundene Werte. */
function StepLine({ buckets, xOf }: { buckets: Bucket[]; xOf: (i: number) => number }) {
  const runs = toRuns(buckets);
  return (
    <g>
      {runs.map((r, idx) => {
        const x0 = xOf(r.from);
        const x1 = xOf(r.to);
        const prev = runs[idx - 1];
        const connector = prev && prev.state !== "unknown" && r.state !== "unknown";
        if (r.state === "unknown") {
          return (
            <rect
              key={r.from}
              x={x0}
              y={TOP}
              width={x1 - x0}
              height={BOTTOM - TOP}
              fill="none"
              stroke="var(--color-sa-grey)"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          );
        }
        const y = r.state === "ok" ? TOP : BOTTOM;
        return (
          <g key={r.from}>
            <rect x={x0} y={TOP} width={x1 - x0} height={BOTTOM - TOP} fill={r.state === "ok" ? "url(#sa-ok)" : "url(#sa-fail)"} />
            <line x1={x0} x2={x1} y1={y} y2={y} stroke={COLORS[r.state]} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {connector && (
              <line x1={x0} x2={x0} y1={TOP} y2={BOTTOM} stroke="var(--color-sa-red)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            )}
          </g>
        );
      })}
    </g>
  );
}

/** 7/30 Tage: gestapelte Anteile ok / Fehler / fehlend je Zeitfenster. */
function StackedColumns({ buckets, xOf }: { buckets: Bucket[]; xOf: (i: number) => number }) {
  const span = BOTTOM - TOP;
  return (
    <g>
      {buckets.map((b, i) => {
        const x = xOf(i) + 0.4;
        const w = Math.max(0.5, xOf(i + 1) - xOf(i) - 0.8);
        const okH = (Math.min(b.ok, b.expected) / b.expected) * span;
        const failH = (Math.min(b.failed, b.expected - Math.min(b.ok, b.expected)) / b.expected) * span;
        const missH = span - okH - failH;
        return (
          <g key={b.start}>
            <rect x={x} y={BOTTOM - okH} width={w} height={okH} fill="var(--color-sa-green)" fillOpacity="0.55" />
            <rect x={x} y={BOTTOM - okH - failH} width={w} height={failH} fill="var(--color-sa-red)" />
            {missH > 0.5 && <rect x={x} y={TOP} width={w} height={missH} fill="var(--color-sa-grey)" fillOpacity="0.22" />}
          </g>
        );
      })}
    </g>
  );
}
