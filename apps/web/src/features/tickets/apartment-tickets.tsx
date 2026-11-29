import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, ChevronRight } from "lucide-react";

import { localizeTicketTitle, priorityLabel } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import type { Ticket } from "@/domain/types";
import { ticketStatusLabel } from "@/features/apartments/condition";
import { Card, Segmented } from "@/ui/primitives";

import { isOpen } from "./rules";

export type TicketTab = "offen" | "vergangen";

/** Kompakte Ticket-Übersicht eines Apartments: kleines Icon, Titel, Priorität und Direktlink. */
export function ApartmentTickets({
  tickets,
  tab,
  onTabChange,
}: {
  tickets: Ticket[];
  tab: TicketTab;
  onTabChange: (tab: TicketTab) => void;
}) {
  const { lang, t } = useI18n();
  const open = tickets.filter(isOpen);
  const past = tickets.filter((t) => !isOpen(t)).sort((a, b) => b.closedAt! - a.closedAt!);
  const shown = tab === "offen" ? open : past;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[20px] font-normal tracking-tight">Tickets</h2>
        <Segmented
          value={tab}
          options={[
            { value: "offen", label: `${t("Offen", "Open")} · ${open.length}` },
            { value: "vergangen", label: `${t("Vergangen", "Past")} · ${past.length}` },
          ]}
          onChange={onTabChange}
        />
      </div>

      {shown.length ? (
        <div className="grid gap-2">
          {shown.map((ticket) => {
            const ticketOpen = isOpen(ticket);
            return (
              <Link
                key={ticket.id}
                to="/tickets"
                search={{ status: ticketOpen ? undefined : "abgeschlossen", id: ticket.id }}
                className="group block"
              >
                <Card className="flex items-center gap-3 px-4 py-3 transition-colors group-hover:bg-sa-chip/50">
                  {ticketOpen ? (
                    <AlertCircle className="size-5 shrink-0 text-sa-red" />
                  ) : (
                    <CheckCircle2 className="size-5 shrink-0 text-sa-muted" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[14px] text-sa-ink">{localizeTicketTitle(ticket.title, lang)}</span>
                      <span className="shrink-0 rounded-full bg-sa-chip px-2 py-0.5 text-[11px] text-sa-ink">
                        {priorityLabel(ticket.priority, lang)}
                      </span>
                    </div>
                    <div className="truncate text-[12px] text-sa-muted">
                      #{ticket.id} · {ticketOpen ? ticketStatusLabel(ticket, lang) : t("Abgeschlossen", "Closed")}
                    </div>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-sa-muted transition-transform group-hover:translate-x-0.5 group-hover:text-sa-ink" />
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <p className="rounded-2xl bg-sa-card/60 py-5 text-center text-[13px] text-sa-muted">
          {tab === "offen" ? t("Kein offener Vorfall.", "No open incidents.") : t("Keine vergangenen Tickets.", "No past tickets.")}
        </p>
      )}
    </section>
  );
}
