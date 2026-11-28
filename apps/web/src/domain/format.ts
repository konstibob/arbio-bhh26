import type { Occupancy, Priority, Team, TicketStage, WlanStatus } from "@/domain/types";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const TEAM_LABEL: Record<Team, string> = {
  guest_comm_de_at: "Guest Communication",
  property_management_de: "PM Berlin",
  property_management_at: "PM Wien",
  pm_lead_de: "PM-Leitung DE",
  pm_lead_at: "PM-Leitung AT",
  technician: "Technik",
};

export const OCCUPANCY_LABEL: Record<Occupancy, string> = {
  belegt: "Belegt",
  anreise: "Anreise heute",
  leer: "Leer",
};

export const WLAN_LABEL: Record<WlanStatus, string> = {
  online: "WLAN online",
  instabil: "WLAN instabil",
  gestoert: "WLAN gestört",
  kein_signal: "Kein Signal",
  inaktiv: "Überwachung pausiert",
};

export const STAGE_LABEL: Record<TicketStage, string> = {
  erkannt: "Erkannt",
  diagnose: "Diagnose",
  einsatz: "Einsatz",
  pruefung: "Prüfung",
  abgeschlossen: "Abgeschlossen",
};

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: "Dringend",
  P2: "Hoch",
  P3: "Normal",
};

const timeFmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
const dateTimeFmt = new Intl.DateTimeFormat("de-DE", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatTime(ts: number) {
  return timeFmt.format(ts);
}

export function formatDay(ts: number) {
  return dayFmt.format(ts);
}

export function formatDateTime(ts: number) {
  return dateTimeFmt.format(ts);
}

/** "14:30" für heute, sonst "Fr., 27.11. 14:30". */
export function formatRelativeDay(ts: number, now: number) {
  const sameDay = new Date(ts).toDateString() === new Date(now).toDateString();
  return sameDay ? formatTime(ts) : `${formatDay(ts)} ${formatTime(ts)}`;
}

export function formatDuration(ms: number) {
  const minutes = Math.round(Math.abs(ms) / MINUTE);
  if (minutes < 60) return `${minutes} Min.`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} Std. ${m} Min.` : `${h} Std.`;
}
