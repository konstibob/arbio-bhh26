import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";

import { OCCUPANCY_LABEL } from "@/domain/format";
import type { ListFilters, ListOrigin } from "@/domain/search";
import type { ApartmentView } from "@/domain/store";
import { ticketSummary } from "@/features/apartments/condition";
import { DayStrip, Dot, toneText } from "@/ui/primitives";

/**
 * Eine Kachel beantwortet: was geht nicht, seit wann, wer kümmert sich.
 * `compact` blendet die Detailzeile aus (für ruhige Apartments).
 */
export function ApartmentTile({
  apartment: a,
  from,
  filters,
  compact = false,
}: {
  apartment: ApartmentView;
  from: ListOrigin;
  filters: ListFilters;
  compact?: boolean;
}) {
  const { condition, openTicket } = a;

  return (
    <Link
      to="/apartments/$apartmentId"
      params={{ apartmentId: a.id }}
      search={{ ...filters, from }}
      className={cn(
        "flex flex-col rounded-2xl bg-sa-card transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.15)]",
        compact ? "gap-3 p-4" : "gap-4 p-5",
      )}
    >
      <div className="flex items-center gap-2 text-[13px]">
        <Dot tone={condition.tone} />
        <span className={toneText(condition.tone)}>{condition.label}</span>
        <span className="ml-auto text-sa-muted">
          {/* Für in der App angelegte Wohnungen gibt es keine Buchungen, also keine Belegung. */}
          {a.live && "Live"}
          {a.live && !a.createdInApp && " · "}
          {!a.createdInApp && OCCUPANCY_LABEL[a.occupancy]}
        </span>
      </div>

      <div>
        <div className={cn("tracking-tight", compact ? "text-[15px]" : "text-[19px]")}>{a.name}</div>
        {!compact && <div className="mt-1 text-[13px] text-sa-muted">{condition.detail}</div>}
      </div>

      <DayStrip cells={a.strip} />

      <div className="truncate text-[13px]">
        {openTicket ? (
          <>
            <span className="text-sa-muted">#{openTicket.id}</span> {ticketSummary(openTicket)}
          </>
        ) : (
          <span className="text-sa-muted">{compact ? condition.detail : "Kein offenes Ticket"}</span>
        )}
      </div>
    </Link>
  );
}
