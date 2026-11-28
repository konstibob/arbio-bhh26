import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { ticketSummary } from "@/features/apartments/condition";
import { APARTMENTS } from "@/domain/demo-data";
import { formatRelativeDay } from "@/domain/format";
import { isEscalated, isOpen } from "@/features/tickets/rules";
import { useSensarbio } from "@/domain/store";
import type { Ticket } from "@/domain/types";

import { Card, Dot } from "@/ui/primitives";

export function TicketTable({ tickets }: { tickets: Ticket[] }) {
  const { state } = useSensarbio();

  if (tickets.length === 0) {
    return <p className="py-16 text-center text-[14px] text-sa-muted">Keine Tickets.</p>;
  }

  return (
    <Card className="divide-y divide-sa-line px-2">
      {tickets.map((t) => {
        const apartment = APARTMENTS.find((a) => a.id === t.apartmentId)!;
        const open = isOpen(t);
        const overdue = open && state.now > t.dueAt;
        return (
          <Link
            key={t.id}
            to="/apartments/$apartmentId"
            params={{ apartmentId: t.apartmentId }}
            search={{ from: "tickets", tickets: open ? "offen" : "vergangen" }}
            className="grid grid-cols-[minmax(200px,1.2fr)_minmax(160px,1fr)_minmax(220px,1.4fr)_180px] items-center gap-6 rounded-xl px-4 py-4 text-[14px] hover:bg-sa-bg/70"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Dot tone={!open ? "ok" : isEscalated(t) || t.priority !== "P3" ? "bad" : "warn"} />
              {apartment.name}
            </span>
            <span className="truncate">
              {t.title} <span className="text-sa-muted">· {t.priority}</span>
            </span>
            <span className="truncate text-sa-muted">{open ? ticketSummary(t) : "Abgeschlossen"}</span>
            <span className={cn("text-right whitespace-nowrap", overdue ? "text-sa-red" : "text-sa-muted")}>
              {open ? `Frist ${formatRelativeDay(t.dueAt, state.now)}` : formatRelativeDay(t.closedAt!, state.now)}
            </span>
          </Link>
        );
      })}
    </Card>
  );
}
