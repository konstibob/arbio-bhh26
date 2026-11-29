import type { City, Occupancy, Priority, Team, TicketStage, WlanStatus } from "@/domain/types";
import type { ListOrigin } from "@/domain/search";
import type { RangeKey } from "@/features/wlan/wlan";

export type Language = "de" | "en";

export const APP_LANG_KEY = "sensarbio:lang";

export function readInitialLanguage(): Language {
  if (typeof window === "undefined") return "de";
  const stored = window.localStorage.getItem(APP_LANG_KEY) ?? window.localStorage.getItem("sensarbio:speech-lang");
  return stored === "en" ? "en" : "de";
}

export function localeFor(lang: Language): string {
  return lang === "en" ? "en-GB" : "de-DE";
}

export function tx(lang: Language, de: string, en: string): string {
  return lang === "en" ? en : de;
}

const TEAM_LABELS: Record<Language, Record<Team, string>> = {
  de: {
    guest_comm_de_at: "Guest Communication",
    property_management_de: "PM Berlin",
    property_management_at: "PM Wien",
    pm_lead_de: "PM-Leitung DE",
    pm_lead_at: "PM-Leitung AT",
    technician: "Technik",
  },
  en: {
    guest_comm_de_at: "Guest Communication",
    property_management_de: "PM Berlin",
    property_management_at: "PM Vienna",
    pm_lead_de: "PM Lead DE",
    pm_lead_at: "PM Lead AT",
    technician: "Technician",
  },
};

const OCCUPANCY_LABELS: Record<Language, Record<Occupancy, string>> = {
  de: {
    belegt: "Belegt",
    anreise: "Anreise heute",
    leer: "Leer",
  },
  en: {
    belegt: "Occupied",
    anreise: "Arriving today",
    leer: "Vacant",
  },
};

const WLAN_LABELS: Record<Language, Record<WlanStatus, string>> = {
  de: {
    online: "WLAN online",
    instabil: "WLAN instabil",
    gestoert: "WLAN gestört",
    kein_signal: "Kein Signal",
    inaktiv: "Überwachung pausiert",
  },
  en: {
    online: "Wi-Fi online",
    instabil: "Wi-Fi unstable",
    gestoert: "Wi-Fi outage",
    kein_signal: "No signal",
    inaktiv: "Monitoring paused",
  },
};

const STAGE_LABELS: Record<Language, Record<TicketStage, string>> = {
  de: {
    erkannt: "Erkannt",
    diagnose: "Diagnose",
    einsatz: "Einsatz",
    pruefung: "Prüfung",
    abgeschlossen: "Abgeschlossen",
  },
  en: {
    erkannt: "Detected",
    diagnose: "Diagnosis",
    einsatz: "Dispatched",
    pruefung: "Verification",
    abgeschlossen: "Closed",
  },
};

const PRIORITY_LABELS: Record<Language, Record<Priority, string>> = {
  de: {
    P1: "Dringend",
    P2: "Hoch",
    P3: "Normal",
  },
  en: {
    P1: "Urgent",
    P2: "High",
    P3: "Normal",
  },
};

const ORIGIN_LABELS: Record<Language, Record<ListOrigin, string>> = {
  de: {
    uebersicht: "Übersicht",
    apartments: "Apartments",
    tickets: "Tickets",
  },
  en: {
    uebersicht: "Overview",
    apartments: "Apartments",
    tickets: "Tickets",
  },
};

const RANGE_LABELS: Record<Language, Record<RangeKey, { label: string; bucketLabel: string }>> = {
  de: {
    "24h": { label: "24 Std.", bucketLabel: "je Messung" },
    "7d": { label: "7 Tage", bucketLabel: "je Stunde" },
    "30d": { label: "30 Tage", bucketLabel: "je 6 Std." },
  },
  en: {
    "24h": { label: "24h", bucketLabel: "per reading" },
    "7d": { label: "7 days", bucketLabel: "per hour" },
    "30d": { label: "30 days", bucketLabel: "per 6h" },
  },
};

export function teamLabel(team: Team, lang: Language = "de"): string {
  return TEAM_LABELS[lang][team];
}

export function occupancyLabel(occupancy: Occupancy, lang: Language = "de"): string {
  return OCCUPANCY_LABELS[lang][occupancy];
}

export function wlanLabel(status: WlanStatus, lang: Language = "de"): string {
  return WLAN_LABELS[lang][status];
}

export function stageLabel(stage: TicketStage, lang: Language = "de"): string {
  return STAGE_LABELS[lang][stage];
}

export function priorityLabel(priority: Priority, lang: Language = "de"): string {
  return PRIORITY_LABELS[lang][priority];
}

export function originLabel(origin: ListOrigin, lang: Language = "de"): string {
  return ORIGIN_LABELS[lang][origin];
}

export function cityLabel(city: City | string, lang: Language = "de"): string {
  if (lang === "en" && city === "Wien") return "Vienna";
  return city;
}

export function rangeLabel(range: RangeKey, lang: Language = "de"): string {
  return RANGE_LABELS[lang][range].label;
}

export function rangeBucketLabel(range: RangeKey, lang: Language = "de"): string {
  return RANGE_LABELS[lang][range].bucketLabel;
}

const TICKET_TITLE_EN: Record<string, string> = {
  "WLAN ausgefallen": "Wi-Fi outage",
  "Sensor ohne Heartbeat": "Sensor missing heartbeat",
  "WLAN instabil": "Unstable Wi-Fi",
};

export function localizeTicketTitle(title: string, lang: Language = "de"): string {
  if (lang !== "en") return title;
  return TICKET_TITLE_EN[title] ?? title;
}

export function localizeGuestStay(stay: string, lang: Language = "de"): string {
  if (lang !== "en") return stay;
  return stay
    .replace("26. Nov. – 1. Dez.", "Nov 26 – Dec 1")
    .replace("21. Nov. – 3. Dez.", "Nov 21 – Dec 3")
    .replace("25. – 29. Nov.", "Nov 25 – 29")
    .replaceAll("Dez.", "Dec");
}

export function localizeTicketText(text: string, lang: Language = "de"): string {
  if (lang !== "en") return text;
  const exact: Record<string, string> = {
    "Drei fehlgeschlagene Internettests; Gast arbeitet vor Ort (5 Nächte)":
      "Three failed internet tests; guest working remotely (5 nights)",
    "Drei fehlgeschlagene Internettests in Folge": "Three consecutive failed internet tests",
    "Drei fehlgeschlagene Internettests": "Three failed internet tests",
    "Wiederholt fehlgeschlagene Tests seit gestern Mittag": "Repeated failed tests since yesterday noon",
    "PM Berlin bestätigt Übernahme und beauftragt Technik": "PM Berlin confirms handover and dispatches technician",
    "Gast fragen, ob Internet geht; ESP-Stromversorgung prüfen": "Ask guest if internet works; check ESP power supply",
    "Dritten Kontrolltest abwarten, Gast über Behebung informieren":
      "Wait for third control test, inform guest of resolution",
    "Ursache klären, ggf. Technik beauftragen": "Investigate root cause, dispatch technician if needed",
    "Technik vor Ort, danach drei Kontrolltests": "Technician on site, followed by three control tests",
    "Priorität Hoch bestätigt: Gast arbeitet vor Ort, Aufenthalt 5 Nächte":
      "High priority confirmed: guest working remotely, 5-night stay",
    "WLAN-Daten erneut gesendet, Router-Neustart durch Gast ohne Erfolg":
      "Wi-Fi credentials re-sent, guest router restart unsuccessful",
    "Übergabe an PM Berlin angefragt, Guest Communication bleibt bis zur Annahme zuständig":
      "Handover to PM Berlin requested; Guest Communication stays responsible until accepted",
    "Erneut fehlgeschlagene Tests, Vorfall aktualisiert (Frist unverändert)":
      "Tests failed again, incident updated (deadline unchanged)",
    "9 Min. ohne Heartbeat → Bewertung angelegt": "9 min without heartbeat → review opened",
    "Drei auffällige Tests → Vorfall erzeugt": "Three failed tests → incident created",
    "Übergabe an PM Wien angefragt": "Handover to PM Vienna requested",
    "PM Wien hat übernommen": "PM Vienna took over",
    "Technik beauftragt (Repeater tauschen). Fallverantwortung bleibt bei PM Wien":
      "Technician dispatched (replace repeater). PM Vienna remains responsible",
    "Kontrolltest fehlgeschlagen, Serie zurückgesetzt": "Control test failed, streak reset",
    "Vorfall aus Messungen erzeugt": "Incident created from readings",
    "Router-Neustart durch Gast, drei gute Kontrolltests": "Guest restarted router, three passed control tests",
    "Technik beauftragt (Glasfaser-Modem)": "Technician dispatched (fiber modem)",
    "Drei gute Kontrolltests, Gast informiert": "Three passed control tests, guest informed",
    "hat das Ticket übernommen": "took over the ticket",
    "Gast über Behebung informiert": "Guest informed of resolution",
    "Behebung bestätigt, Gast informiert, Vorfall geschlossen": "Fix verified, guest informed, incident closed",
  };
  if (exact[text]) return exact[text];

  return text
    .replace(/^Seit (\d{2}:\d{2}) kein Heartbeat\. Internetzustand unbekannt, kein Ausfall belegt$/, "No heartbeat since $1. Internet status unknown, no outage confirmed")
    .replace(/^Drei fehlgeschlagene Tests \((.+)\) → Vorfall erzeugt$/, "Three failed tests ($1) → incident created")
    .replace(/^Einzelne gute Messung um (\d{2}:\d{2}), Störung nicht beendet$/, "Single passing reading at $1, outage ongoing")
    .replace(/^Kontrolltest ok \((\d+\/\d+)\)$/, "Control test passed ($1)")
    .replace(/^hat die Übernahme für (.+) bestätigt$/, "confirmed handover for $1")
    .replace(/^(.+) hat übernommen$/, "$1 took over")
    .replace(/^hat (.+) zugewiesen$/, "assigned $1")
    .replace(/^Zuweisung aufgehoben, (.+) bleibt zuständig$/, "Unassigned; $1 stays responsible")
    .replace(/^Übergabe an (.+) zurückgezogen$/, "Handover to $1 withdrawn")
    .replace(/^Übergabe an (.+) angefragt, (.+) bleibt bis zur Annahme zuständig$/, "Handover to $1 requested; $2 stays responsible until accepted")
    .replace(/^Technik beauftragt\. Fallverantwortung bleibt bei (.+)$/, "Technician dispatched. $1 remains responsible")
    .replace(/^Keine Übernahme bis (\d{2}:\d{2}) → (.+) informiert\. (.+) bleibt zuständig\.$/, "No handover by $1 → $2 notified. $3 remains responsible.")
    .replace(/^Priorität (.+) → (.+)$/, "Priority $1 → $2")
    .replace(/^(\d+) weitere Fehlmessung\(en\), Vorfall aktualisiert$/, "$1 additional failed reading(s), incident updated")
    .replaceAll("PM Wien", "PM Vienna")
    .replaceAll("PM-Leitung DE", "PM Lead DE")
    .replaceAll("PM-Leitung AT", "PM Lead AT")
    .replaceAll("Dringend", "Urgent")
    .replaceAll("Hoch", "High");
}
