import { cn } from "@my-better-t-app/ui/lib/utils";
import { ArrowRight, Check } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { ticketStatusLabel } from "@/features/apartments/condition";
import { formatDuration, formatRelativeDay } from "@/domain/format";
import { localizeTicketText, localizeTicketTitle, priorityLabel, stageLabel, teamLabel } from "@/domain/i18n";
import { CONTROL_TESTS_REQUIRED, closeBlockers, handoverPending, isOpen } from "@/features/tickets/rules";
import { useI18n, useSensarbio } from "@/domain/store";
import type { Ticket, TicketStage } from "@/domain/types";

import { Button, Card, KeyValue, MonoLabel } from "@/ui/primitives";

const STEPS: TicketStage[] = ["erkannt", "diagnose", "einsatz", "pruefung"];

export function TicketCard({ ticket }: { ticket: Ticket }) {
  const { state, dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  const [showLog, setShowLog] = useState(false);
  const now = state.now;
  const at = (ts: number) => formatRelativeDay(ts, now, lang);
  const open = isOpen(ticket);
  const pending = handoverPending(ticket);
  const overdue = open && now > ticket.dueAt;
  const blockers = closeBlockers(ticket, lang);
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
          {t("Verlauf & Nachrichten öffnen", "Open timeline & messages")}
        </Link>
        <span className={cn("ml-auto text-[13px]", overdue ? "text-sa-red" : "text-sa-muted")}>
          {open
            ? `${t("Frist", "Due")} ${at(ticket.dueAt)} · ${
                overdue
                  ? t(`${formatDuration(now - ticket.dueAt, lang)} überfällig`, `${formatDuration(now - ticket.dueAt, lang)} overdue`)
                  : t(`noch ${formatDuration(ticket.dueAt - now, lang)}`, `${formatDuration(ticket.dueAt - now, lang)} left`)
              }`
            : `${t("Geschlossen", "Closed")} ${at(ticket.closedAt!)}`}
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-[22px] tracking-tight">{localizeTicketTitle(ticket.title, lang)}</h3>
        <span className="rounded-full bg-sa-chip px-2 py-0.5 text-[12px]">{priorityLabel(ticket.priority, lang)}</span>
        <span className={cn("text-[14px]", ruleFired ? "text-sa-red" : "text-sa-muted")}>
          {open ? ticketStatusLabel(ticket, lang) : t("Abgeschlossen", "Closed")}
        </span>
      </div>

      {open && (
        <>
          <div className="mt-6">
            <KeyValue
              rows={[
                { label: t("Grund", "Reason"), value: localizeTicketText(ticket.escalationReason, lang) },
                {
                  label: t("Zuständig", "Responsible"),
                  value: (
                    <>
                      {teamLabel(ticket.responsibleTeam, lang)}
                      {pending && <span className="text-sa-muted"> · {t("bleibt bis zur Annahme zuständig", "stays responsible until accepted")}</span>}
                    </>
                  ),
                },
                {
                  label: t("Übergabe", "Handover"),
                  hidden: !ticket.handover,
                  value: ticket.handover?.acceptedAt ? (
                    <>
                      {t(
                        `${teamLabel(ticket.handover.to, lang)} hat ${at(ticket.handover.acceptedAt)} übernommen`,
                        `${teamLabel(ticket.handover.to, lang)} took over at ${at(ticket.handover.acceptedAt)}`,
                      )}
                    </>
                  ) : (
                    <span className={cn(ticket.handover && now > ticket.handover.acceptBy && "text-sa-red")}>
                      {t(
                        `An ${ticket.handover && teamLabel(ticket.handover.to, lang)} angefragt · Annahme bis ${ticket.handover && at(ticket.handover.acceptBy)}`,
                        `Requested from ${ticket.handover && teamLabel(ticket.handover.to, lang)} · Accept by ${ticket.handover && at(ticket.handover.acceptBy)}`,
                      )}
                    </span>
                  ),
                },
                {
                  label: t("Eskalation", "Escalation"),
                  hidden: !rule,
                  value: rule && (
                    <span className="flex flex-wrap items-center gap-2">
                      {ruleFired
                        ? t(
                            `${teamLabel(rule.recipient, lang)} informiert (einmalig, Verantwortung unverändert)`,
                            `${teamLabel(rule.recipient, lang)} notified (once, ownership unchanged)`,
                          )
                        : t(`Ohne Übernahme → ${teamLabel(rule.recipient, lang)}`, `If unaccepted → ${teamLabel(rule.recipient, lang)}`)}
                      {rule.isProposal && <MonoLabel className="rounded-full bg-sa-chip px-2 py-0.5">{t("Regelvorschlag", "Proposed rule")}</MonoLabel>}
                    </span>
                  ),
                },
                {
                  label: t("Gastkontakt", "Guest contact"),
                  value: (
                    <>
                      {teamLabel(ticket.guestContactTeam, lang)}, {t("parallel", "in parallel")}
                      {ticket.guestInformedAt && <span className="text-sa-muted"> · {t("über Behebung informiert", "informed of resolution")}</span>}
                    </>
                  ),
                },
                {
                  label: t("Technik", "Technician"),
                  value: ticket.technicianOrderedAt ? (
                    <>
                      {t("Beauftragt", "Dispatched")} {at(ticket.technicianOrderedAt)}
                      <span className="text-sa-muted"> · {t("Arbeitsauftrag, kein Teamwechsel", "work order, no team change")}</span>
                    </>
                  ) : (
                    <span className="text-sa-muted">{t("Nicht beauftragt", "Not dispatched")}</span>
                  ),
                },
                { label: t("Nächster Schritt", "Next step"), value: localizeTicketText(ticket.nextAction, lang) },
              ]}
            />
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-sa-line pt-5">
            <Stepper stage={ticket.stage} />
            <ControlTests passed={ticket.controlTestsPassed} />
            <div className="ml-auto flex flex-wrap gap-2">
              {pending && (
                <Button variant="ghost" onClick={() => act("accept")}>
                  {t("Übernahme bestätigen", "Confirm handover")}
                </Button>
              )}
              {(ticket.stage === "einsatz" || ticket.stage === "pruefung") && (
                <>
                  <Button variant="ghost" onClick={() => dispatch({ type: "controlTest", ticketId: ticket.id, ok: true })}>
                    {t("Test ok", "Test passed")}
                  </Button>
                  <Button variant="ghost" onClick={() => dispatch({ type: "controlTest", ticketId: ticket.id, ok: false })}>
                    {t("Test fehlgeschlagen", "Test failed")}
                  </Button>
                </>
              )}
              {ticket.stage === "pruefung" && !ticket.guestInformedAt && (
                <Button variant="ghost" onClick={() => act("guestInformed")}>
                  {t("Gast informiert", "Guest informed")}
                </Button>
              )}
              {ticket.stage === "pruefung" ? (
                <Button disabled={blockers.length > 0} title={blockers.join(" · ")} onClick={() => act("close")}>
                  {t("Abschließen", "Close")} <Check className="size-3.5" />
                </Button>
              ) : (
                !ticket.technicianOrderedAt && (
                  <Button onClick={() => act("technician")}>
                    {t("Technik beauftragen", "Dispatch technician")} <ArrowRight className="size-3.5" />
                  </Button>
                )
              )}
            </div>
          </div>
        </>
      )}

      <button type="button" onClick={() => setShowLog((v) => !v)} className="mt-5 text-[13px] text-sa-muted hover:text-sa-ink">
        {showLog
          ? t("Verlauf ausblenden", "Hide timeline")
          : t(`Verlauf anzeigen (${ticket.events.length})`, `Show timeline (${ticket.events.length})`)}
      </button>
      {showLog && (
        <ol className="mt-3 grid gap-2 text-[13px]">
          {[...ticket.events].reverse().map((e, i) => (
            <li key={`${e.at}-${i}`} className="grid grid-cols-[132px_1fr] gap-6">
              <span className="text-sa-muted">{at(e.at)}</span>
              <span>
                {localizeTicketText(e.text, lang)}
                {e.team && <span className="text-sa-muted"> · {teamLabel(e.team, lang)}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function ControlTests({ passed }: { passed: number }) {
  const { t } = useI18n();
  return (
    <span className="flex items-center gap-2 text-[13px] text-sa-muted">
      {t("Kontrolltests", "Control tests")}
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
  const { lang } = useI18n();
  const current = STEPS.indexOf(stage);
  return (
    <ol className="flex items-center gap-2 text-[13px]">
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          {i > 0 && <span className={cn("h-px w-5", i <= current ? "bg-sa-ink" : "bg-sa-line")} />}
          <span className={cn(i === current ? "text-sa-ink" : i < current ? "text-sa-ink/60" : "text-sa-muted/60")}>
            {i < current && <Check className="mr-1 inline size-3" />}
            {stageLabel(s, lang)}
          </span>
        </li>
      ))}
    </ol>
  );
}
