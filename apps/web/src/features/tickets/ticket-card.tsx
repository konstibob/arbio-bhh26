import { cn } from "@my-better-t-app/ui/lib/utils";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { ticketStatusLabel } from "@/features/apartments/condition";
import { PRIORITY_LABEL, STAGE_LABEL, TEAM_LABEL, formatDuration, formatRelativeDay } from "@/domain/format";
import { CONTROL_TESTS_REQUIRED, closeBlockers, handoverPending, isOpen } from "@/features/tickets/rules";
import { useSensarbio } from "@/domain/store";
import type { Ticket, TicketStage } from "@/domain/types";

import { Button, Card, KeyValue, MonoLabel } from "@/ui/primitives";

const STEPS: TicketStage[] = ["erkannt", "diagnose", "einsatz", "pruefung"];

export function TicketCard({ ticket }: { ticket: Ticket }) {
  const { state, dispatch } = useSensarbio();
  const [showLog, setShowLog] = useState(false);
  const now = state.now;
  const at = (t: number) => formatRelativeDay(t, now);
  const open = isOpen(ticket);
  const pending = handoverPending(ticket);
  const overdue = open && now > ticket.dueAt;
  const blockers = closeBlockers(ticket);
  const rule = ticket.handover?.acceptedAt ? undefined : ticket.nextRule;
  const ruleFired = !!rule && ticket.firedRuleIds.includes(rule.id);
  const act = (type: "accept" | "technician" | "guestInformed" | "close") => dispatch({ type, ticketId: ticket.id });

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3">
        <MonoLabel>Ticket #{ticket.id}</MonoLabel>
        <Link
          to="/tickets"
          search={{ status: open ? undefined : "abgeschlossen", id: ticket.id }}
          className="text-[13px] text-sa-brand hover:underline"
        >
          Verlauf & Nachrichten öffnen
        </Link>
        <span className={cn("ml-auto text-[13px]", overdue ? "text-sa-red" : "text-sa-muted")}>
          {open
            ? `Frist ${at(ticket.dueAt)} · ${overdue ? `${formatDuration(now - ticket.dueAt)} überfällig` : `noch ${formatDuration(ticket.dueAt - now)}`}`
            : `Geschlossen ${at(ticket.closedAt!)}`}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[22px] tracking-tight">{ticket.title}</h3>
        <span className="rounded-full bg-sa-chip px-2 py-0.5 text-[12px]">{PRIORITY_LABEL[ticket.priority]}</span>
        <span className={cn("text-[14px]", ruleFired ? "text-sa-red" : "text-sa-muted")}>
          {open ? ticketStatusLabel(ticket) : "Abgeschlossen"}
        </span>
      </div>

      {open && (
        <>
          <div className="mt-6">
            <KeyValue
              rows={[
                { label: "Grund", value: ticket.escalationReason },
                {
                  label: "Zuständig",
                  value: (
                    <>
                      {TEAM_LABEL[ticket.responsibleTeam]}
                      {pending && <span className="text-sa-muted"> · bleibt bis zur Annahme zuständig</span>}
                    </>
                  ),
                },
                {
                  label: "Übergabe",
                  hidden: !ticket.handover,
                  value: ticket.handover?.acceptedAt ? (
                    <>
                      {TEAM_LABEL[ticket.handover.to]} hat {at(ticket.handover.acceptedAt)} übernommen
                    </>
                  ) : (
                    <span className={cn(ticket.handover && now > ticket.handover.acceptBy && "text-sa-red")}>
                      An {ticket.handover && TEAM_LABEL[ticket.handover.to]} angefragt · Annahme bis {ticket.handover && at(ticket.handover.acceptBy)}
                    </span>
                  ),
                },
                {
                  label: "Eskalation",
                  hidden: !rule,
                  value: rule && (
                    <span className="flex flex-wrap items-center gap-2">
                      {ruleFired
                        ? `${TEAM_LABEL[rule.recipient]} informiert (einmalig, Verantwortung unverändert)`
                        : `Ohne Übernahme → ${TEAM_LABEL[rule.recipient]}`}
                      {rule.isProposal && <MonoLabel className="rounded-full bg-sa-chip px-2 py-0.5">Regelvorschlag</MonoLabel>}
                    </span>
                  ),
                },
                {
                  label: "Gastkontakt",
                  value: (
                    <>
                      {TEAM_LABEL[ticket.guestContactTeam]}, parallel
                      {ticket.guestInformedAt && <span className="text-sa-muted"> · über Behebung informiert</span>}
                    </>
                  ),
                },
                {
                  label: "Technik",
                  value: ticket.technicianOrderedAt ? (
                    <>
                      Beauftragt {at(ticket.technicianOrderedAt)}
                      <span className="text-sa-muted"> · Arbeitsauftrag, kein Teamwechsel</span>
                    </>
                  ) : (
                    <span className="text-sa-muted">Nicht beauftragt</span>
                  ),
                },
                { label: "Nächster Schritt", value: ticket.nextAction },
              ]}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-sa-line pt-5">
            <Stepper stage={ticket.stage} />
            <ControlTests passed={ticket.controlTestsPassed} />
            <div className="ml-auto flex flex-wrap gap-2">
              {pending && (
                <Button variant="ghost" onClick={() => act("accept")}>
                  Übernahme bestätigen
                </Button>
              )}
              {(ticket.stage === "einsatz" || ticket.stage === "pruefung") && (
                <>
                  <Button variant="ghost" onClick={() => dispatch({ type: "controlTest", ticketId: ticket.id, ok: true })}>
                    Test ok
                  </Button>
                  <Button variant="ghost" onClick={() => dispatch({ type: "controlTest", ticketId: ticket.id, ok: false })}>
                    Test fehlgeschlagen
                  </Button>
                </>
              )}
              {ticket.stage === "pruefung" && !ticket.guestInformedAt && (
                <Button variant="ghost" onClick={() => act("guestInformed")}>
                  Gast informiert
                </Button>
              )}
              {ticket.stage === "pruefung" ? (
                <Button disabled={blockers.length > 0} title={blockers.join(" · ")} onClick={() => act("close")}>
                  Abschließen <Check className="size-3.5" />
                </Button>
              ) : (
                !ticket.technicianOrderedAt && (
                  <Button onClick={() => act("technician")}>
                    Technik beauftragen <ArrowRight className="size-3.5" />
                  </Button>
                )
              )}
            </div>
          </div>
        </>
      )}

      <button type="button" onClick={() => setShowLog((v) => !v)} className="mt-5 text-[13px] text-sa-muted hover:text-sa-ink">
        {showLog ? "Verlauf ausblenden" : `Verlauf anzeigen (${ticket.events.length})`}
      </button>
      {showLog && (
        <ol className="mt-3 grid gap-2 text-[13px]">
          {[...ticket.events].reverse().map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid grid-cols-[132px_1fr] gap-6">
              <span className="text-sa-muted">{at(e.at)}</span>
              <span>
                {e.text}
                {e.team && <span className="text-sa-muted"> · {TEAM_LABEL[e.team]}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function ControlTests({ passed }: { passed: number }) {
  return (
    <span className="flex items-center gap-2 text-[13px] text-sa-muted">
      Kontrolltests
      {Array.from({ length: CONTROL_TESTS_REQUIRED }, (_, i) => (
        <span key={i} className={cn("size-2 rounded-full", i < passed ? "bg-sa-green" : "bg-sa-chip")} />
      ))}
      <span>
        {passed}/{CONTROL_TESTS_REQUIRED}
      </span>
    </span>
  );
}

function Stepper({ stage }: { stage: TicketStage }) {
  const current = STEPS.indexOf(stage);
  return (
    <ol className="flex items-center gap-2 text-[13px]">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          {i > 0 && <span className={cn("h-px w-5", i <= current ? "bg-sa-ink" : "bg-sa-line")} />}
          <span className={cn(i === current ? "text-sa-ink" : i < current ? "text-sa-ink/60" : "text-sa-muted/60")}>
            {i < current && <Check className="mr-1 inline size-3" />}
            {STAGE_LABEL[s]}
          </span>
        </li>
      ))}
    </ol>
  );
}
