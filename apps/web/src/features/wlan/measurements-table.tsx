import { cn } from "@my-better-t-app/ui/lib/utils";
import { Fragment } from "react";

import { MINUTE, formatDateTime, formatDuration } from "@/domain/format";
import type { Measurement } from "@/domain/types";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";

const LATE_AFTER = MINUTE;

/** Rohmessungen, neueste zuerst. Verspätete Messungen und Lücken ohne Heartbeat sind markiert. */
export function MeasurementsTable({
  measurements,
  now,
  highlightIds = [],
  limit = 120,
}: {
  measurements: Measurement[];
  now: number;
  highlightIds?: string[];
  limit?: number;
}) {
  const rows = [...measurements].sort((a, b) => b.measuredAt - a.measuredAt).slice(0, limit);
  const highlighted = new Set(highlightIds);

  return (
    <div className="max-h-[420px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-sa-card text-left font-mono text-[11px] tracking-wide text-sa-muted uppercase">
          <tr className="border-b border-sa-line">
            <th className="px-4 py-2 font-normal">Messzeit</th>
            <th className="px-4 py-2 font-normal">Empfangen</th>
            <th className="px-4 py-2 font-normal">Gerät</th>
            <th className="px-4 py-2 font-normal">Internettest</th>
            <th className="px-4 py-2 font-normal">Heartbeat</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m, i) => {
            const delay = m.receivedAt - m.measuredAt;
            const newer = i === 0 ? now : rows[i - 1]!.measuredAt;
            const gap = newer - m.measuredAt > HEARTBEAT_TIMEOUT;
            return (
              <Fragment key={m.id}>
                {gap && (
                  <tr className="border-b border-sa-line/70 bg-sa-bg text-sa-muted">
                    <td colSpan={5} className="px-4 py-1.5">
                      Keine Messung von {formatDateTime(m.measuredAt)} bis {i === 0 ? "jetzt" : formatDateTime(newer)} ({formatDuration(newer - m.measuredAt)}). Zustand unbekannt
                    </td>
                  </tr>
                )}
                <tr className={cn("border-b border-sa-line/70 last:border-b-0", highlighted.has(m.id) && "bg-sa-red-soft/50")}>
                  <td className="px-4 py-1.5">{formatDateTime(m.measuredAt)}</td>
                  <td className="px-4 py-1.5">
                    {formatDateTime(m.receivedAt)}
                    {delay > LATE_AFTER && (
                      <span className="ml-2 rounded-full bg-sa-amber-soft px-2 py-0.5 text-[11px] text-[#8a6416]">
                        +{formatDuration(delay)} verspätet
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-1.5 text-sa-muted">{m.deviceId}</td>
                  <td className={cn("px-4 py-1.5", m.internetOk ? "text-[#2f6634]" : "font-medium text-sa-red")}>
                    {m.internetOk ? "Erfolgreich" : "Fehlgeschlagen"}
                    {highlighted.has(m.id) && <span className="ml-2 text-xs text-sa-muted">löste Ticket aus</span>}
                  </td>
                  <td className="px-4 py-1.5 text-sa-muted">{formatDateTime(m.heartbeatAt)}</td>
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {measurements.length > limit && (
        <p className="border-t border-sa-line px-4 py-2 text-xs text-sa-muted">
          Neueste {limit} von {measurements.length} Messungen. Vollständig per CSV.
        </p>
      )}
    </div>
  );
}
