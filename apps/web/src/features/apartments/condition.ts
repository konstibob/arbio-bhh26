import { healthNeedsAttention, type SensorHealth } from "@/features/devices/sensor-health";
import { HOUR, MINUTE, STAGE_LABEL, TEAM_LABEL, formatRelativeDay } from "@/domain/format";
import { handoverPending, isEscalated } from "@/features/tickets/rules";
import type { Apartment, Measurement, Ticket, WlanStatus } from "@/domain/types";
import { bucketizeSpan, latestMeasurement, wlanStatus } from "@/features/wlan/wlan";

export type Tone = "bad" | "warn" | "idle" | "ok";

/**
 * Ein Zustand je Apartment, der beantwortet "was geht gerade nicht?".
 * Sensor- und Überwachungszustand sind darin aufgegangen, statt eigene Spalten zu bekommen.
 */
export interface Condition {
  status: WlanStatus;
  tone: Tone;
  label: string;
  detail: string;
}

export const TONE_ORDER: Record<Tone, number> = { bad: 0, warn: 1, idle: 2, ok: 3 };

export function describeCondition(
  apartment: Apartment,
  measurements: Measurement[],
  now: number,
  heartbeatTimeoutMs?: number,
): Condition {
  const status = wlanStatus(apartment, measurements, now, heartbeatTimeoutMs);
  const last = latestMeasurement(measurements);
  const at = (t: number) => formatRelativeDay(t, now);

  switch (status) {
    case "gestoert": {
      const sorted = measurements.filter((m) => now - m.measuredAt < 24 * HOUR).sort((a, b) => b.measuredAt - a.measuredAt);
      const lastOk = sorted.find((m) => m.internetOk);
      // Ältester Fehltest nach dem letzten erfolgreichen Test = Beginn der aktuellen Störung.
      const firstFail = sorted.filter((m) => !lastOk || m.measuredAt > lastOk.measuredAt).at(-1);
      return { status, tone: "bad", label: "Kein Internet", detail: firstFail ? `Tests schlagen seit ${at(firstFail.measuredAt)} fehl` : "Tests schlagen fehl" };
    }
    case "instabil": {
      const fails = measurements.filter((m) => !m.internetOk && now - m.measuredAt <= 30 * MINUTE).length;
      return { status, tone: "warn", label: "Internet instabil", detail: `${fails} Fehltest${fails === 1 ? "" : "s"} in 30 Min.` };
    }
    case "kein_signal":
      return {
        status,
        tone: "idle",
        label: "Sensor offline",
        detail: last ? `Kein Heartbeat seit ${at(last.heartbeatAt)} · Internet unbekannt` : "Noch kein Heartbeat",
      };
    case "inaktiv":
      return { status, tone: "idle", label: "Überwachung pausiert", detail: "Sensor bewusst abgeschaltet" };
    case "online":
      return { status, tone: "ok", label: "Alles ok", detail: last ? `Letzter Test ${at(last.measuredAt)}` : "" };
  }
}

/** 24 Std. in halbstündigen Zellen. Zellen mit zu wenig Messungen bleiben grau statt grün. */
export function dayStrip(measurements: Measurement[], now: number): Tone[] {
  return bucketizeSpan(measurements, now, 24 * HOUR, 30 * MINUTE).map((b) => {
    if (b.failed > 0) return b.failed * 2 >= b.ok + b.failed ? "bad" : "warn";
    return b.ok * 2 >= b.expected ? "ok" : "idle";
  });
}

/** Kurzer Status ohne Team, für Stellen, an denen das Team separat steht. */
export function ticketStatusLabel(ticket: Ticket) {
  if (isEscalated(ticket)) return "Eskaliert";
  if (handoverPending(ticket)) return "Wartet auf Übernahme";
  return STAGE_LABEL[ticket.stage];
}

/** Eine Zeile: wer kümmert sich gerade worum. */
export function ticketSummary(ticket: Ticket) {
  if (isEscalated(ticket)) return `Eskaliert an ${TEAM_LABEL[ticket.escalatedTo!]}`;
  if (handoverPending(ticket)) return `Wartet auf Übernahme durch ${TEAM_LABEL[ticket.handover!.to]}`;
  return `${STAGE_LABEL[ticket.stage]} · ${TEAM_LABEL[ticket.responsibleTeam]}`;
}

/** Gehört auf die Übersicht: Störung, unklarer Sensor oder offenes Ticket. */
export function needsAttention(a: { condition: Condition; openTicket?: Ticket; healthRows?: { health: SensorHealth }[] }) {
  return !!a.openTicket || (a.condition.status !== "inaktiv" && !!a.healthRows?.some(row => healthNeedsAttention(row.health))) || a.condition.tone === "bad" || a.condition.tone === "warn" || a.condition.status === "kein_signal";
}

export function matchesConditionFilter(a: { condition: Condition; openTicket?: Ticket; healthRows?: { health: SensorHealth }[] }, filter: "stoerung" | "ok" | "pausiert") {
  if (filter === "pausiert") return a.condition.status === "inaktiv";
  if (filter === "ok") return a.condition.status === "online" && !needsAttention(a);
  return needsAttention(a);
}
