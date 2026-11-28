export type City = "Berlin" | "Wien";

/** Belegung ist unabhängig von Überwachung und WLAN-Zustand. */
export type Occupancy = "belegt" | "anreise" | "leer";

export type Team =
  | "guest_comm_de_at"
  | "property_management_de"
  | "property_management_at"
  | "pm_lead_de"
  | "pm_lead_at"
  | "technician";

export interface Apartment {
  id: string;
  /** Listing-Referenz aus dem PMS, z. B. LST-7304 */
  ref: string;
  name: string;
  /** Gebäude/Property aus dem PMS, z. B. "Lindenhof". */
  building: string;
  city: City;
  occupancy: Occupancy;
  /** Überwachung aktiv ≠ WLAN online: ein pausierter Sensor sagt nichts über das WLAN. */
  monitoringActive: boolean;
  deviceId: string;
  temperatureC: number;
  /** Guest arbeitet vor Ort / bleibt ≥ 3 Nächte → WLAN-Ausfall dringlicher (HOW_WE_WORK §8). */
  guestWorksFromFlat: boolean;
}

/**
 * Eine einzelne Messung des ESP. Messzeit und Empfangszeit sind getrennt,
 * damit verspätet gelieferte Messungen den Verlauf ergänzen können,
 * ohne aktuelle Prioritäten blind zurückzusetzen.
 */
export interface Measurement {
  id: string;
  apartmentId: string;
  deviceId: string;
  measuredAt: number;
  receivedAt: number;
  internetOk: boolean;
  heartbeatAt: number;
}

/** Grün = Test ok, Rot = Test fehlgeschlagen, Grau = keine verwertbare Messung. */
export type SlotState = "ok" | "fail" | "unknown";

export type WlanStatus = "online" | "instabil" | "gestoert" | "kein_signal" | "inaktiv";

export type Priority = "P1" | "P2" | "P3";

export type TicketStage = "erkannt" | "diagnose" | "einsatz" | "pruefung" | "abgeschlossen";

export interface Handover {
  from: Team;
  to: Team;
  requestedAt: number;
  /** Bis wann die Übernahme bestätigt sein muss, sonst greift die nächste Regelstufe. */
  acceptBy: number;
  acceptedAt?: number;
}

export interface EscalationRule {
  id: string;
  /** Regelstufe, pro Ticket höchstens einmal ausgelöst. */
  stage: number;
  label: string;
  recipient: Team;
  /** true = Vorschlag aus dem Konzept, nicht durch Unterlagen verbindlich festgelegt. */
  isProposal: boolean;
}

export type TicketEventType =
  | "erstellt"
  | "signal"
  | "uebergabe_angefragt"
  | "uebergabe_angenommen"
  | "eskaliert"
  | "technik_beauftragt"
  | "gast_informiert"
  | "kontrolltest"
  | "prioritaet"
  | "zugewiesen"
  | "notiz"
  | "abgeschlossen";

export interface TicketEvent {
  at: number;
  type: TicketEventType;
  text: string;
  team?: Team;
  /** Handelnde Person; fehlt bei automatischen Ereignissen. */
  by?: string;
}

export interface Ticket {
  id: number;
  apartmentId: string;
  title: string;
  stage: TicketStage;
  priority: Priority;
  /** Bestätigtes P2 bleibt bei Funkstille P2. */
  priorityConfirmed: boolean;
  responsibleTeam: Team;
  /** Persönlicher Bearbeiter aus dem zuständigen Team; ohne bleibt das Team zuständig. */
  assignee?: string;
  escalationReason: string;
  /** Frist für die Behebung; wird durch neue Messungen nicht zurückgesetzt. */
  dueAt: number;
  handover?: Handover;
  /** Nächste Eskalationsstufe, falls die Übergabe nicht rechtzeitig angenommen wird. */
  nextRule?: EscalationRule;
  firedRuleIds: string[];
  escalatedTo?: Team;
  /** Arbeitsauftrag an Technik, kein Wechsel der Fallverantwortung. */
  technicianOrderedAt?: number;
  guestContactTeam: Team;
  guestInformedAt?: number;
  /** Aufeinanderfolgende gute Kontrolltests; ein Fehler setzt die Serie zurück. */
  controlTestsPassed: number;
  nextAction: string;
  triggeringMeasurementIds: string[];
  events: TicketEvent[];
  closedAt?: number;
}

export interface Employee {
  name: string;
  team: Team;
}

export type Channel = "WhatsApp" | "Booking.com" | "Airbnb";

/** Gast mit laufendem Aufenthalt im Apartment des Tickets. */
export interface Guest {
  name: string;
  channel: Channel;
  stay: string;
}

export interface GuestMessage {
  ticketId: number;
  at: number;
  from: "gast" | "team" | "automatisch";
  /** Absender bei Teamnachrichten. */
  by?: string;
  body: string;
}
