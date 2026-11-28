import { TEAM_LABEL, formatTime } from "@/domain/format";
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
    { at: now, type: "prioritaet", text: `Priorität ${ticket.priority} → ${proposed} (${apartment.occupancy})` },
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

/** Teamwechsel nur mit bestätigter Übernahme. Frist bleibt unverändert. */
export function acceptHandover(ticket: Ticket, now: number): Ticket {
  if (!ticket.handover || ticket.handover.acceptedAt) return ticket;
  const to = ticket.handover.to;
  return withEvent(
    {
      ...ticket,
      responsibleTeam: to,
      handover: { ...ticket.handover, acceptedAt: now },
      stage: advanceTo(ticket.stage, "diagnose"),
    },
    { at: now, type: "uebergabe_angenommen", text: `${TEAM_LABEL[to]} hat übernommen`, team: to },
  );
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

export function markGuestInformed(ticket: Ticket, now: number): Ticket {
  if (ticket.guestInformedAt) return ticket;
  return withEvent(
    { ...ticket, guestInformedAt: now },
    { at: now, type: "gast_informiert", text: "Gast informiert", team: ticket.guestContactTeam },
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

export function closeBlockers(ticket: Ticket): string[] {
  const blockers: string[] = [];
  if (ticket.controlTestsPassed < CONTROL_TESTS_REQUIRED)
    blockers.push(`${CONTROL_TESTS_REQUIRED - ticket.controlTestsPassed} Kontrolltest(s) fehlen`);
  if (!ticket.guestInformedAt) blockers.push("Gast noch nicht informiert");
  return blockers;
}

export function closeTicket(ticket: Ticket, now: number): Ticket {
  if (closeBlockers(ticket).length) return ticket;
  return withEvent(
    { ...ticket, stage: "abgeschlossen", closedAt: now, nextAction: "–" },
    { at: now, type: "abgeschlossen", text: "Behebung bestätigt, Gast informiert, Vorfall geschlossen" },
  );
}
