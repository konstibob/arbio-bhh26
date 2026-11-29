import { Link } from "@tanstack/react-router";
import { AlertCircle, CheckCircle2, ChevronRight } from "lucide-react";

import { PRIORITY_LABEL } from "@/domain/format";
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
            { value: "offen", label: `Offen · ${open.length}` },
            { value: "vergangen", label: `Vergangen · ${past.length}` },
          ]}
          onChange={onTabChange}
        />
      </div>

      {shown.length ? (
        <div className="grid gap-2">
          {shown.map((t) => {
            const ticketOpen = isOpen(t);
            return (
              <Link
                key={t.id}
                to="/tickets"
                search={{ status: ticketOpen ? undefined : "abgeschlossen", id: t.id }}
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
                      <span className="truncate text-[14px] text-sa-ink">{t.title}</span>
                      <span className="shrink-0 rounded-full bg-sa-chip px-2 py-0.5 text-[11px] text-sa-ink">
                        {PRIORITY_LABEL[t.priority]}
                      </span>
                    </div>
                    <div className="truncate text-[12px] text-sa-muted">
                      #{t.id} · {ticketOpen ? ticketStatusLabel(t) : "Abgeschlossen"}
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
          {tab === "offen" ? "Kein offener Vorfall." : "Keine vergangenen Tickets."}
        </p>
      )}
    </section>
  );
}
