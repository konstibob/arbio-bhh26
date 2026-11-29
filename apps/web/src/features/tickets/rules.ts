import { MINUTE, PRIORITY_LABEL, TEAM_LABEL, formatTime } from "@/domain/format";
import { teamLabel, tx, type Language } from "@/domain/i18n";
import type { Apartment, Measurement, Priority, Team, Ticket, TicketEvent, TicketStage } from "@/domain/types";

const STAGE_ORDER: TicketStage[] = ["erkannt", "diagnose", "einsatz", "pruefung", "abgeschlossen"];
export const CONTROL_TESTS_REQUIRED = 3;

function withEvent(ticket: Ticket, event: TicketEvent): Ticket {
  return { ...ticket, events: [...ticket.events, event] };
}

function advanceTo(stage: TicketStage, target: TicketStage): TicketStage {
  return STAGE_ORDER.indexOf(target) > STAGE_ORDER.indexOf(stage) ? target : stage;
}

export function isOpen(ticket: Ticket) {
  return ticket.stage !== "abgeschlossen";
}

export function handoverPending(ticket: Ticket) {
  return !!ticket.handover && !ticket.handover.acceptedAt;
}

export function isEscalated(ticket: Ticket) {
  return isOpen(ticket) && !!ticket.escalatedTo;
}

/** Ein offener WLAN-Vorfall je Apartment. */
export function openTicketFor(tickets: Ticket[], apartmentId: string) {
  return tickets.find((t) => t.apartmentId === apartmentId && isOpen(t));
}

export function initialPriority(apartment: Apartment): Priority {
  if (apartment.occupancy === "leer") return "P3";
  return apartment.guestWorksFromFlat ? "P2" : "P3";
}

/**
 * Neue Fehlmessung: aktualisiert den offenen Vorfall statt ein zweites Ticket
 * anzulegen. Die Frist wird dabei nicht zurückgesetzt.
 */
export function upsertWlanIncident(
  tickets: Ticket[],
  apartment: Apartment,
  failed: Measurement[],
  now: number,
  nextId: number,
): Ticket[] {
  const open = openTicketFor(tickets, apartment.id);
  if (open) {
    return tickets.map((t) =>
      t.id === open.id
        ? withEvent(
            {
              ...t,
              triggeringMeasurementIds: [
                ...t.triggeringMeasurementIds,
                ...failed.map((m) => m.id).filter((id) => !t.triggeringMeasurementIds.includes(id)),
              ],
            },
            { at: now, type: "signal", text: `${failed.length} weitere Fehlmessung(en), Vorfall aktualisiert` },
          )
        : t,
    );
  }
  const owner: Team = apartment.city === "Berlin" ? "property_management_de" : "property_management_at";
  const ticket: Ticket = {
    id: nextId,
    apartmentId: apartment.id,
    title: "WLAN ausgefallen",
    stage: "erkannt",
    priority: initialPriority(apartment),
    priorityConfirmed: false,
    responsibleTeam: owner,
    escalationReason: "Drei fehlgeschlagene Internettests in Folge",
    dueAt: now + 2 * 60 * 60_000,
    firedRuleIds: [],
    guestContactTeam: "guest_comm_de_at",
    controlTestsPassed: 0,
    nextAction: "Ursache klären, ggf. Technik beauftragen",
    triggeringMeasurementIds: failed.map((m) => m.id),
    events: [{ at: now, type: "erstellt", text: "Vorfall aus Messungen erzeugt", team: owner }],
  };
  return [...tickets, ticket];
}

/**
 * Priorität neu bewerten, z. B. bei neuer Anreise. Bestätigtes P2 wird bei
 * Funkstille nicht heruntergestuft.
 */
export function reassessPriority(ticket: Ticket, apartment: Apartment, now: number): Ticket {
  const proposed = initialPriority(apartment);
  const rank = { P1: 1, P2: 2, P3: 3 } as const;
  if (rank[proposed] >= rank[ticket.priority]) return ticket;
  return withEvent(
    { ...ticket, priority: proposed },
    { at: now, type: "prioritaet", text: `Priorität ${PRIORITY_LABEL[ticket.priority]} → ${PRIORITY_LABEL[proposed]} (${apartment.occupancy})` },
  );
}

export function requestHandover(ticket: Ticket, to: Team, now: number, acceptWithinMs: number): Ticket {
  return withEvent(
    {
      ...ticket,
      handover: { from: ticket.responsibleTeam, to, requestedAt: now, acceptBy: now + acceptWithinMs },
    },
    {
      at: now,
      type: "uebergabe_angefragt",
      text: `Übergabe an ${TEAM_LABEL[to]} angefragt, ${TEAM_LABEL[ticket.responsibleTeam]} bleibt bis zur Annahme zuständig`,
      team: ticket.responsibleTeam,
    },
  );
}

/**
 * Teamwechsel nur mit bestätigter Übernahme. Frist bleibt unverändert,
 * der bisherige Bearbeiter gehört nicht zum neuen Team und wird entfernt.
 */
export function acceptHandover(ticket: Ticket, now: number, by?: string): Ticket {
  if (!ticket.handover || ticket.handover.acceptedAt) return ticket;
  const to = ticket.handover.to;
  return withEvent(
    {
      ...ticket,
      responsibleTeam: to,
      assignee: undefined,
      handover: { ...ticket.handover, acceptedAt: now },
      stage: advanceTo(ticket.stage, "diagnose"),
    },
    { at: now, type: "uebergabe_angenommen", text: by ? `hat die Übernahme für ${TEAM_LABEL[to]} bestätigt` : `${TEAM_LABEL[to]} hat übernommen`, team: to, by },
  );
}

/** Teams, die einen Fall verantworten können. Leitungen und Technik werden informiert bzw. beauftragt. */
export const OWNER_TEAMS: Team[] = ["guest_comm_de_at", "property_management_de", "property_management_at"];

const HANDOVER_ACCEPT_WITHIN = 30 * MINUTE;

/**
 * Teamauswahl im Ticket: fragt eine Übergabe an (mit Eskalationsregel an die
 * zuständige Leitung) oder zieht eine offene Anfrage zurück.
 */
export function changeTeam(ticket: Ticket, to: Team, by: string, now: number): Ticket {
  const pending = handoverPending(ticket);
  if (pending && to === ticket.handover!.to) return ticket;
  if (to === ticket.responsibleTeam) {
    if (!pending) return ticket;
    return withEvent(
      { ...ticket, handover: undefined, nextRule: undefined },
      { at: now, type: "uebergabe_angefragt", text: `Übergabe an ${TEAM_LABEL[ticket.handover!.to]} zurückgezogen`, by },
    );
  }
  const requested = requestHandover({ ...ticket, handover: undefined }, to, now, HANDOVER_ACCEPT_WITHIN);
  const lead: Team | undefined =
    to === "property_management_de" ? "pm_lead_de" : to === "property_management_at" ? "pm_lead_at" : undefined;
  const last = requested.events.length - 1;
  return {
    ...requested,
    nextRule: lead && {
      id: `uebernahme-${to}-${now}`,
      stage: 1,
      label: "Ohne Übernahme an Leitung",
      recipient: lead,
      isProposal: true,
    },
    events: requested.events.map((e, i) => (i === last ? { ...e, by } : e)),
  };
}

/** Persönliche Zuweisung innerhalb des zuständigen Teams; `undefined` gibt den Fall ans Team zurück. */
export function assign(ticket: Ticket, assignee: string | undefined, by: string, now: number): Ticket {
  if (ticket.assignee === assignee) return ticket;
  const text = !assignee
    ? `Zuweisung aufgehoben, ${TEAM_LABEL[ticket.responsibleTeam]} bleibt zuständig`
    : assignee === by
      ? "hat das Ticket übernommen"
      : `hat ${assignee} zugewiesen`;
  return withEvent({ ...ticket, assignee }, { at: now, type: "zugewiesen", text, team: ticket.responsibleTeam, by });
}

export function setPriority(ticket: Ticket, priority: Priority, by: string, now: number): Ticket {
  if (ticket.priority === priority) return ticket;
  return withEvent(
    { ...ticket, priority, priorityConfirmed: true },
    {
      at: now,
      type: "prioritaet",
      text: `Priorität ${PRIORITY_LABEL[ticket.priority]} → ${PRIORITY_LABEL[priority]}`,
      by,
    },
  );
}

export function addNote(ticket: Ticket, text: string, by: string, now: number): Ticket {
  return withEvent(ticket, { at: now, type: "notiz", text, by });
}

export interface Workflow {
  at: number;
  label: string;
  fired: boolean;
  isProposal: boolean;
}

/** Nächste automatische Regel: wann sie greift und wohin der Fall dann geht. */
export function nextWorkflow(ticket: Ticket, lang: Language = "de"): Workflow | undefined {
  const rule = ticket.nextRule;
  if (!isOpen(ticket) || !rule || !ticket.handover || ticket.handover.acceptedAt) return undefined;
  const fired = ticket.firedRuleIds.includes(rule.id);
  const recipient = teamLabel(rule.recipient, lang);
  return {
    at: ticket.handover.acceptBy,
    label: fired ? tx(lang, `${recipient} informiert`, `${recipient} notified`) : `→ ${recipient}`,
    fired,
    isProposal: rule.isProposal,
  };
}

/**
 * Prüft fällige Regelstufen. Jede Stufe feuert pro Ticket höchstens einmal,
 * die bisherige Verantwortung bleibt bestehen.
 */
export function applyClock(ticket: Ticket, now: number): Ticket {
  const rule = ticket.nextRule;
  if (!isOpen(ticket) || !rule || !handoverPending(ticket)) return ticket;
  if (now < ticket.handover!.acceptBy || ticket.firedRuleIds.includes(rule.id)) return ticket;
  return withEvent(
    { ...ticket, escalatedTo: rule.recipient, firedRuleIds: [...ticket.firedRuleIds, rule.id] },
    {
      at: now,
      type: "eskaliert",
      text: `Keine Übernahme bis ${formatTime(ticket.handover!.acceptBy)} → ${TEAM_LABEL[rule.recipient]} informiert. ${TEAM_LABEL[ticket.responsibleTeam]} bleibt zuständig.`,
      team: rule.recipient,
    },
  );
}

/** Arbeitsauftrag, kein Wechsel der Fallverantwortung. */
export function orderTechnician(ticket: Ticket, now: number): Ticket {
  if (ticket.technicianOrderedAt) return ticket;
  return withEvent(
    {
      ...ticket,
      technicianOrderedAt: now,
      stage: advanceTo(ticket.stage, "einsatz"),
      nextAction: "Technik vor Ort, danach drei Kontrolltests",
    },
    {
      at: now,
      type: "technik_beauftragt",
      text: `Technik beauftragt. Fallverantwortung bleibt bei ${TEAM_LABEL[ticket.responsibleTeam]}`,
      team: ticket.responsibleTeam,
    },
  );
}

export function markGuestInformed(ticket: Ticket, now: number, by?: string): Ticket {
  if (ticket.guestInformedAt) return ticket;
  return withEvent(
    { ...ticket, guestInformedAt: now },
    { at: now, type: "gast_informiert", text: "Gast über Behebung informiert", team: ticket.guestContactTeam, by },
  );
}

/** Erneute Fehler unterbrechen die Kontrollserie. */
export function recordControlTest(ticket: Ticket, ok: boolean, now: number): Ticket {
  const passed = ok ? Math.min(CONTROL_TESTS_REQUIRED, ticket.controlTestsPassed + 1) : 0;
  return withEvent(
    { ...ticket, controlTestsPassed: passed, stage: advanceTo(ticket.stage, "pruefung") },
    {
      at: now,
      type: "kontrolltest",
      text: ok ? `Kontrolltest ok (${passed}/${CONTROL_TESTS_REQUIRED})` : "Kontrolltest fehlgeschlagen, Serie zurückgesetzt",
    },
  );
}

export function closeBlockers(ticket: Ticket, lang: Language = "de"): string[] {
  const blockers: string[] = [];
  if (ticket.controlTestsPassed < CONTROL_TESTS_REQUIRED) {
    const missing = CONTROL_TESTS_REQUIRED - ticket.controlTestsPassed;
    blockers.push(tx(lang, `${missing} Kontrolltest(s) fehlen`, `${missing} control test${missing === 1 ? "" : "s"} remaining`));
  }
  if (!ticket.guestInformedAt) blockers.push(tx(lang, "Gast noch nicht informiert", "Guest not yet informed"));
  return blockers;
}

export function closeTicket(ticket: Ticket, now: number): Ticket {
  if (closeBlockers(ticket).length) return ticket;
  return withEvent(
    { ...ticket, stage: "abgeschlossen", closedAt: now, nextAction: "–" },
    { at: now, type: "abgeschlossen", text: "Behebung bestätigt, Gast informiert, Vorfall geschlossen" },
  );
}
