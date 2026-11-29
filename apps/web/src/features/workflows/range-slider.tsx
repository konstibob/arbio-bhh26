import { useRef, type KeyboardEvent, type PointerEvent } from "react";

export interface SliderZone {
  /** Ende der Zone in Einheiten (oder `max` für die letzte Zone). */
  to: number;
  color: string;
}

export interface SliderThumb {
  id: string;
  value: number;
  borderColor: string;
  label: string;
  ariaLabel: string;
}

interface ZoneRangeSliderProps {
  min: number;
  max: number;
  step?: number;
  minGap?: number;
  thumbs: SliderThumb[];
  zones: SliderZone[];
  ticks: string[];
  onChange: (index: number, nextValue: number) => void;
}

/**
 * Ruhiger Multi-Thumb-Range-Slider für Temperatur- und Feuchte-Korridore.
 * Marker begrenzen sich gegenseitig, sodass ungültige Reihenfolgen ausgeschlossen sind.
 */
export function ZoneRangeSlider({
  min,
  max,
  step = 1,
  minGap = step,
  thumbs,
  zones,
  ticks,
  onChange,
}: ZoneRangeSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const span = max - min;
  const pct = (v: number) => Math.min(100, Math.max(0, ((v - min) / span) * 100));

  const clampForIndex = (index: number, raw: number) => {
    const lower = index === 0 ? min : thumbs[index - 1]!.value + minGap;
    const upper = index === thumbs.length - 1 ? max : thumbs[index + 1]!.value - minGap;
    const snapped = Math.round((raw - min) / step) * step + min;
    const clamped = Math.min(upper, Math.max(lower, snapped));
    return Number(clamped.toFixed(2));
  };

  const handlePointerDown = (index: number) => (e: PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);

    const updateFromClientX = (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const next = clampForIndex(index, min + ratio * span);
      if (next !== thumbs[index]!.value) onChange(index, next);
    };

    const onMove = (ev: globalThis.PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
    };

    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
    target.addEventListener("pointercancel", onUp);
  };

  const handleKeyDown = (index: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? step
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -step
          : 0;
    if (!delta) return;
    e.preventDefault();
    const next = clampForIndex(index, thumbs[index]!.value + delta);
    if (next !== thumbs[index]!.value) onChange(index, next);
  };

  // Zonen in Prozent-Segmente umrechnen
  let prevPct = 0;
  const segments = zones.map((z) => {
    const endPct = pct(z.to);
    const seg = { left: prevPct, width: Math.max(0, endPct - prevPct), color: z.color };
    prevPct = endPct;
    return seg;
  });

  return (
    <div className="select-none pt-6 pb-1">
      <div ref={trackRef} className="relative h-2.5 rounded-full bg-sa-bg">
        <div className="absolute inset-0 overflow-hidden rounded-full">
          {segments.map((seg, i) => (
            <div
              key={i}
              className="absolute inset-y-0"
              style={{ left: `${seg.left}%`, width: `${seg.width}%`, backgroundColor: seg.color }}
            />
          ))}
        </div>

        {thumbs.map((thumb, idx) => (
          <button
            key={thumb.id}
            type="button"
            role="slider"
            aria-label={thumb.ariaLabel}
            aria-valuemin={idx === 0 ? min : thumbs[idx - 1]!.value + minGap}
            aria-valuemax={idx === thumbs.length - 1 ? max : thumbs[idx + 1]!.value - minGap}
            aria-valuenow={thumb.value}
            onPointerDown={handlePointerDown(idx)}
            onKeyDown={handleKeyDown(idx)}
            style={{ left: `${pct(thumb.value)}%`, borderColor: thumb.borderColor }}
            className="absolute top-1/2 z-10 -ml-2.5 -mt-2.5 size-5 cursor-grab rounded-full border-2 bg-white shadow-sm transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-sa-brand/30 active:scale-110 active:cursor-grabbing"
          >
            <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 font-mono text-[11px] font-semibold whitespace-nowrap text-sa-ink tabular-nums">
              {thumb.label}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-2.5 flex justify-between font-mono text-[10.5px] text-sa-muted">
        {ticks.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
    </div>
  );
}
