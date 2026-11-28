export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Letzter Sonntag des Monats, 01:00 UTC (Beginn/Ende der EU-Sommerzeit). */
function lastSundayAt1Utc(year: number, month: number) {
  const d = new Date(Date.UTC(year, month + 1, 0, 1));
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.getTime();
}

/** UTC-Offset von Europe/Berlin und Europe/Vienna in ms. */
export function berlinOffset(utcMs: number) {
  const year = new Date(utcMs).getUTCFullYear();
  const summer = utcMs >= lastSundayAt1Utc(year, 2) && utcMs < lastSundayAt1Utc(year, 9);
  return (summer ? 2 : 1) * HOUR;
}

/** "2026-11-28" + "15:00" in Berliner Ortszeit → Unix ms. */
export function berlinTime(date: string, time = "00:00") {
  const naive = Date.parse(`${date}T${time}:00Z`);
  return naive - berlinOffset(naive - HOUR);
}

/** Nächster Werktag (Mo–Fr) nach `from`, um `hour` Uhr Berliner Zeit. */
export function nextWorkingDayAt(from: number, hour: number) {
  const local = new Date(from + berlinOffset(from));
  for (let i = 1; i <= 7; i++) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + i));
    const weekday = d.getUTCDay();
    if (weekday !== 0 && weekday !== 6) {
      return berlinTime(d.toISOString().slice(0, 10), `${String(hour).padStart(2, "0")}:00`);
    }
  }
  throw new Error("unreachable");
}
