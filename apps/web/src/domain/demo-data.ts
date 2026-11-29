/**
 * Demo-Daten. Apartments und Teams stammen aus dem arbio-Datenpaket,
 * die WLAN-Messhistorie ist erfunden (im Datenpaket gibt es noch keine).
 */
import { DAY, HOUR, MINUTE, formatTime } from "@/domain/format";
import type { Apartment, Employee, Guest, GuestMessage, Measurement, Ticket } from "@/domain/types";
import { MEASUREMENT_INTERVAL } from "@/features/wlan/wlan";

/** Referenzzeitpunkt der hinterlegten Szenarien – wird beim Laden auf die echte Uhrzeit verschoben. */
const SNAPSHOT_REF = new Date(2026, 10, 28, 14, 20, 0).getTime();
export const DEMO_NOW = Date.now();
/** Messungen werden 24 Std. voraus erzeugt, damit die Live-Uhr ohne Lücken weiterlaufen kann. */
export const DEMO_HORIZON = DEMO_NOW + 24 * HOUR;

const at = (hh: number, mm: number, dayOffset = 0) =>
  DEMO_NOW + (new Date(2026, 10, 28 + dayOffset, hh, mm, 0).getTime() - SNAPSHOT_REF);

export const APARTMENTS: Apartment[] = [
  { id: "unt-a80ad179fd0b", ref: "LST-7304", name: "Lindenhof Loft 31", building: "Lindenhof", city: "Berlin", occupancy: "belegt", monitoringActive: true, deviceId: "esp-l31", temperatureC: 21.4, guestWorksFromFlat: true },
  { id: "unt-467bd4d4d64f", ref: "LST-7306", name: "Kanalblick Work and Stay", building: "Kanalblick", city: "Berlin", occupancy: "belegt", monitoringActive: true, deviceId: "esp-kws", temperatureC: 22.0, guestWorksFromFlat: true },
  { id: "unt-cab3955b7c25", ref: "LST-7310", name: "Stadtbahn Studio", building: "Stadtbahn", city: "Wien", occupancy: "belegt", monitoringActive: true, deviceId: "esp-sbs", temperatureC: 20.8, guestWorksFromFlat: false },
  { id: "unt-04d1cfc2733a", ref: "LST-7301", name: "Lindenhof Studio 11", building: "Lindenhof", city: "Berlin", occupancy: "anreise", monitoringActive: true, deviceId: "esp-l11", temperatureC: 20.1, guestWorksFromFlat: false },
  { id: "unt-6afae923ccc8", ref: "LST-7302", name: "Lindenhof Balcony 21", building: "Lindenhof", city: "Berlin", occupancy: "belegt", monitoringActive: true, deviceId: "esp-l21", temperatureC: 21.9, guestWorksFromFlat: false },
  { id: "unt-f781c5368a2e", ref: "LST-7303", name: "Lindenhof Garden Flat 02", building: "Lindenhof", city: "Berlin", occupancy: "belegt", monitoringActive: true, deviceId: "esp-l02", temperatureC: 22.3, guestWorksFromFlat: false },
  { id: "unt-01c572fed84c", ref: "LST-7305", name: "Kanalblick Loft", building: "Kanalblick", city: "Berlin", occupancy: "anreise", monitoringActive: true, deviceId: "esp-kbl", temperatureC: 19.6, guestWorksFromFlat: false },
  { id: "unt-a3bd2dc97b50", ref: "LST-7307", name: "Hofgarten Classic 3", building: "Hofgarten", city: "Wien", occupancy: "leer", monitoringActive: false, deviceId: "esp-hc3", temperatureC: 17.2, guestWorksFromFlat: false },
  { id: "unt-7c8c5824772c", ref: "LST-7308", name: "Hofgarten Family 7", building: "Hofgarten", city: "Wien", occupancy: "anreise", monitoringActive: true, deviceId: "esp-hf7", temperatureC: 21.0, guestWorksFromFlat: false },
  { id: "unt-f7264edf7620", ref: "LST-7309", name: "Hofgarten Penthouse", building: "Hofgarten", city: "Wien", occupancy: "belegt", monitoringActive: true, deviceId: "esp-hph", temperatureC: 22.6, guestWorksFromFlat: false },
];

/** Feuchtewerte für die simulierten Apartments bei aktiver Messung. */
export const DEMO_HUMIDITY: Record<string, number> = {
  "unt-a80ad179fd0b": 72, "unt-467bd4d4d64f": 48, "unt-cab3955b7c25": 62,
  "unt-04d1cfc2733a": 46, "unt-6afae923ccc8": 50, "unt-f781c5368a2e": 45,
  "unt-01c572fed84c": 52, "unt-a3bd2dc97b50": 47, "unt-7c8c5824772c": 51, "unt-f7264edf7620": 49,
};

type Episode =
  | { kind: "fail" | "gap"; from: number; to: number }
  | { kind: "flaky"; from: number; to: number; failRate: number }
  /** Messungen gepuffert und erst nach `to` übertragen. */
  | { kind: "late"; from: number; to: number };

const ago = (ms: number) => DEMO_NOW - ms;

const EPISODES: Record<string, Episode[]> = {
  "unt-a80ad179fd0b": [
    { kind: "gap", from: ago(20 * DAY + 5 * HOUR), to: ago(20 * DAY) },
    { kind: "fail", from: ago(12 * DAY + 40 * MINUTE), to: ago(12 * DAY) },
    { kind: "late", from: ago(7 * DAY + 2 * HOUR), to: ago(7 * DAY) },
    { kind: "fail", from: ago(4 * DAY + 3 * HOUR), to: ago(4 * DAY + HOUR) },
    { kind: "fail", from: at(20, 45, -1), to: at(22, 0, -1) },
    { kind: "gap", from: at(2, 30), to: at(4, 45) },
    { kind: "fail", from: at(13, 17), to: at(13, 48) },
    { kind: "fail", from: at(14, 5), to: DEMO_HORIZON },
  ],
  "unt-467bd4d4d64f": [
    { kind: "flaky", from: ago(2 * DAY + 3 * HOUR), to: ago(2 * DAY + HOUR), failRate: 0.2 },
    { kind: "gap", from: at(13, 38), to: DEMO_HORIZON },
  ],
  "unt-cab3955b7c25": [
    { kind: "flaky", from: ago(26 * HOUR), to: at(14, 8), failRate: 0.35 },
    { kind: "fail", from: at(14, 9), to: at(14, 13) },
  ],
  "unt-6afae923ccc8": [{ kind: "fail", from: ago(29 * HOUR), to: ago(28 * HOUR + 20 * MINUTE) }],
  "unt-a3bd2dc97b50": [{ kind: "gap", from: ago(3 * DAY), to: DEMO_HORIZON }],
  "unt-f7264edf7620": [{ kind: "gap", from: ago(4 * DAY + 6 * HOUR), to: ago(4 * DAY + 2 * HOUR) }],
};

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

function generateMeasurements(apartment: Apartment): Measurement[] {
  const rand = mulberry32(hash(apartment.id));
  const episodes = EPISODES[apartment.id] ?? [];
  const out: Measurement[] = [];
  const start = Math.floor((DEMO_NOW - 31 * DAY) / MEASUREMENT_INTERVAL) * MEASUREMENT_INTERVAL;

  for (let slot = start; slot <= DEMO_HORIZON; slot += MEASUREMENT_INTERVAL) {
    const active = episodes.filter((e) => slot >= e.from && slot < e.to);
    if (active.some((e) => e.kind === "gap")) continue;

    const measuredAt = slot + Math.floor(rand() * 15_000);
    let internetOk = true;
    for (const e of active) {
      if (e.kind === "fail") internetOk = false;
      if (e.kind === "flaky" && rand() < e.failRate) internetOk = false;
    }
    const late = active.find((e) => e.kind === "late");
    const receivedAt = late ? late.to + 5 * MINUTE + (measuredAt - late.from) / 100 : measuredAt + 2_000 + Math.floor(rand() * 18_000);

    out.push({
      id: `${apartment.deviceId}-${slot}`,
      apartmentId: apartment.id,
      deviceId: apartment.deviceId,
      measuredAt,
      receivedAt,
      internetOk,
      heartbeatAt: measuredAt,
    });
  }
  return out;
}

const cache = new Map<string, Measurement[]>();

export function measurementsFor(apartmentId: string): Measurement[] {
  let m = cache.get(apartmentId);
  if (!m) {
    const apartment = APARTMENTS.find((a) => a.id === apartmentId);
    m = apartment ? generateMeasurements(apartment) : [];
    cache.set(apartmentId, m);
  }
  return m;
}

function failedIdsBetween(apartmentId: string, from: number, to: number, limit: number) {
  return measurementsFor(apartmentId)
    .filter((m) => !m.internetOk && m.measuredAt >= from && m.measuredAt < to)
    .slice(0, limit)
    .map((m) => m.id);
}

export const INITIAL_TICKETS: Ticket[] = [
  {
    id: 104,
    apartmentId: "unt-a80ad179fd0b",
    title: "WLAN ausgefallen",
    stage: "diagnose",
    priority: "P2",
    priorityConfirmed: true,
    responsibleTeam: "guest_comm_de_at",
    assignee: "Lena Hartmann",
    escalationReason: "Drei fehlgeschlagene Internettests; Gast arbeitet vor Ort (5 Nächte)",
    dueAt: at(16, 26),
    handover: { from: "guest_comm_de_at", to: "property_management_de", requestedAt: at(13, 45), acceptBy: at(14, 30) },
    nextRule: { id: "wlan-uebernahme-1", stage: 1, label: "Ohne Übernahme an PM-Leitung", recipient: "pm_lead_de", isProposal: true },
    firedRuleIds: [],
    guestContactTeam: "guest_comm_de_at",
    controlTestsPassed: 0,
    nextAction: "PM Berlin bestätigt Übernahme und beauftragt Technik",
    triggeringMeasurementIds: failedIdsBetween("unt-a80ad179fd0b", at(13, 17), at(13, 30), 3),
    events: [
      { at: at(13, 26), type: "erstellt", text: `Drei fehlgeschlagene Tests (${formatTime(at(13, 17))}, ${formatTime(at(13, 20))}, ${formatTime(at(13, 23))}) → Vorfall erzeugt`, team: "guest_comm_de_at" },
      { at: at(13, 28), type: "prioritaet", text: "Priorität Hoch bestätigt: Gast arbeitet vor Ort, Aufenthalt 5 Nächte", team: "guest_comm_de_at" },
      { at: at(13, 40), type: "signal", text: "WLAN-Daten erneut gesendet, Router-Neustart durch Gast ohne Erfolg", team: "guest_comm_de_at" },
      { at: at(13, 45), type: "uebergabe_angefragt", text: "Übergabe an PM Berlin angefragt, Guest Communication bleibt bis zur Annahme zuständig", team: "guest_comm_de_at" },
      { at: at(13, 51), type: "signal", text: `Einzelne gute Messung um ${formatTime(at(13, 48))}, Störung nicht beendet` },
      { at: at(14, 8), type: "signal", text: "Erneut fehlgeschlagene Tests, Vorfall aktualisiert (Frist unverändert)" },
    ],
  },
  {
    id: 103,
    apartmentId: "unt-467bd4d4d64f",
    title: "Sensor ohne Heartbeat",
    stage: "diagnose",
    priority: "P3",
    priorityConfirmed: false,
    responsibleTeam: "property_management_de",
    assignee: "Sophie Wendt",
    escalationReason: `Seit ${formatTime(at(13, 38))} kein Heartbeat. Internetzustand unbekannt, kein Ausfall belegt`,
    dueAt: at(10, 0, 2),
    firedRuleIds: [],
    guestContactTeam: "guest_comm_de_at",
    controlTestsPassed: 0,
    nextAction: "Gast fragen, ob Internet geht; ESP-Stromversorgung prüfen",
    triggeringMeasurementIds: [],
    events: [
      { at: at(13, 47), type: "erstellt", text: "9 Min. ohne Heartbeat → Bewertung angelegt", team: "property_management_de" },
    ],
  },
  {
    id: 102,
    apartmentId: "unt-cab3955b7c25",
    title: "WLAN instabil",
    stage: "pruefung",
    priority: "P3",
    priorityConfirmed: false,
    responsibleTeam: "property_management_at",
    assignee: "Katharina Gruber",
    escalationReason: "Wiederholt fehlgeschlagene Tests seit gestern Mittag",
    dueAt: at(18, 0),
    handover: { from: "guest_comm_de_at", to: "property_management_at", requestedAt: at(12, 50, -1), acceptBy: at(13, 35, -1), acceptedAt: at(13, 5, -1) },
    firedRuleIds: [],
    technicianOrderedAt: at(9, 30),
    guestContactTeam: "guest_comm_de_at",
    controlTestsPassed: 2,
    nextAction: "Dritten Kontrolltest abwarten, Gast über Behebung informieren",
    triggeringMeasurementIds: failedIdsBetween("unt-cab3955b7c25", ago(26 * HOUR), ago(25 * HOUR), 3),
    events: [
      { at: at(12, 40, -1), type: "erstellt", text: "Drei auffällige Tests → Vorfall erzeugt", team: "guest_comm_de_at" },
      { at: at(12, 50, -1), type: "uebergabe_angefragt", text: "Übergabe an PM Wien angefragt", team: "guest_comm_de_at" },
      { at: at(13, 5, -1), type: "uebergabe_angenommen", text: "PM Wien hat übernommen", team: "property_management_at" },
      { at: at(9, 30), type: "technik_beauftragt", text: "Technik beauftragt (Repeater tauschen). Fallverantwortung bleibt bei PM Wien", team: "property_management_at" },
      { at: at(14, 9), type: "kontrolltest", text: "Kontrolltest fehlgeschlagen, Serie zurückgesetzt" },
      { at: at(14, 18), type: "kontrolltest", text: "Kontrolltest ok (2/3)" },
    ],
  },
  {
    id: 101,
    apartmentId: "unt-6afae923ccc8",
    title: "WLAN ausgefallen",
    stage: "abgeschlossen",
    priority: "P3",
    priorityConfirmed: false,
    responsibleTeam: "property_management_de",
    escalationReason: "Drei fehlgeschlagene Internettests",
    dueAt: ago(26 * HOUR),
    firedRuleIds: [],
    guestContactTeam: "guest_comm_de_at",
    guestInformedAt: ago(27 * HOUR),
    controlTestsPassed: 3,
    nextAction: "–",
    triggeringMeasurementIds: [],
    closedAt: ago(27 * HOUR),
    events: [
      { at: ago(29 * HOUR - 9 * MINUTE), type: "erstellt", text: "Vorfall aus Messungen erzeugt" },
      { at: ago(27 * HOUR), type: "abgeschlossen", text: "Router-Neustart durch Gast, drei gute Kontrolltests" },
    ],
  },
  {
    id: 87,
    apartmentId: "unt-a80ad179fd0b",
    title: "WLAN ausgefallen",
    stage: "abgeschlossen",
    priority: "P3",
    priorityConfirmed: false,
    responsibleTeam: "property_management_de",
    escalationReason: "Drei fehlgeschlagene Internettests",
    dueAt: ago(12 * DAY - 2 * HOUR),
    firedRuleIds: [],
    technicianOrderedAt: ago(12 * DAY - 10 * MINUTE),
    guestContactTeam: "guest_comm_de_at",
    guestInformedAt: ago(12 * DAY - HOUR),
    controlTestsPassed: 3,
    nextAction: "–",
    triggeringMeasurementIds: [],
    closedAt: ago(12 * DAY - HOUR),
    events: [
      { at: ago(12 * DAY + 31 * MINUTE), type: "erstellt", text: "Vorfall aus Messungen erzeugt" },
      { at: ago(12 * DAY - 10 * MINUTE), type: "technik_beauftragt", text: "Technik beauftragt (Glasfaser-Modem)" },
      { at: ago(12 * DAY - HOUR), type: "abgeschlossen", text: "Drei gute Kontrolltests, Gast informiert" },
    ],
  },
];

/** Mitarbeiter aus people.json. Die Demo läuft aus Sicht von Sophie Wendt (PM Berlin). */
export const EMPLOYEES: Employee[] = [
  { name: "Lena Hartmann", team: "guest_comm_de_at" },
  { name: "Tomás Ribeiro", team: "guest_comm_de_at" },
  { name: "Aylin Demir", team: "guest_comm_de_at" },
  { name: "Marek Nowak", team: "guest_comm_de_at" },
  { name: "Jonas Albrecht", team: "property_management_de" },
  { name: "Sophie Wendt", team: "property_management_de" },
  { name: "Katharina Gruber", team: "property_management_at" },
  { name: "Stefan Huber", team: "property_management_at" },
];

export const CURRENT_USER = EMPLOYEES.find((e) => e.name === "Sophie Wendt")!;

/** Gäste laut reservations.json; Ticket 87 lag in einem früheren Aufenthalt. */
export const TICKET_GUESTS: Record<number, Guest> = {
  104: { name: "Anna Zielińska", channel: "Booking.com", stay: "26. Nov. – 1. Dez." },
  103: { name: "Henrik Lund", channel: "WhatsApp", stay: "21. Nov. – 3. Dez." },
  102: { name: "Chloé Laurent", channel: "Airbnb", stay: "25. – 29. Nov." },
  101: { name: "Sarah Whitfield", channel: "Airbnb", stay: "25. – 29. Nov." },
};

/** Gastnachrichten zu den Demo-Tickets. Erfunden, passend zum Ticketverlauf. */
export const INITIAL_MESSAGES: GuestMessage[] = [
  { ticketId: 104, at: at(13, 27), from: "automatisch", body: "Hi Anna, our sensor shows that the internet in your apartment is down. Could you unplug the router in the hallway cupboard for 30 seconds and plug it back in?" },
  { ticketId: 104, at: at(13, 36), from: "gast", body: "Done, still no internet. The light on the box is red. My partner has a video call at 15:00." },
  { ticketId: 104, at: at(13, 40), from: "team", by: "Lena Hartmann", body: "Thank you for trying, Anna. Here are the wifi details again: Lindenhof-31 / Dachboden-3376. If it still does not work, we will send a technician today." },
  { ticketId: 104, at: at(14, 12), from: "gast", body: "Still nothing. Is there a café nearby we could use until it is fixed?" },
  { ticketId: 103, at: at(13, 52), from: "team", by: "Lena Hartmann", body: "Hi Henrik, quick check from Arbio: is your internet working right now?" },
  { ticketId: 103, at: at(14, 3), from: "gast", body: "Yes, wifi works fine. The small white box next to the router has no light though. I think I unplugged it to charge my laptop, sorry!" },
  { ticketId: 102, at: at(13, 10, -1), from: "team", by: "Katharina Gruber", body: "Bonjour Chloé, we noticed that the wifi in your studio is unstable. A technician will replace the repeater tomorrow morning. Sorry for the trouble!" },
  { ticketId: 102, at: at(13, 25, -1), from: "gast", body: "Merci, no problem. It works most of the time." },
  { ticketId: 102, at: at(11, 40), from: "team", by: "Katharina Gruber", body: "The technician has replaced the repeater. Is the wifi stable for you now?" },
  { ticketId: 102, at: at(11, 52), from: "gast", body: "Yes, much better, thank you!" },
];
