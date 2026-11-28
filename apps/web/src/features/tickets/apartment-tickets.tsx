import type { Ticket } from "@/domain/types";
import { Segmented } from "@/ui/primitives";

import { isOpen } from "./rules";
import { TicketCard } from "./ticket-card";

export type TicketTab = "offen" | "vergangen";

/** Tickets eines Apartments: offener Vorfall oder vergangene Vorfälle. */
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
      <Segmented
        className="mb-3"
        value={tab}
        options={[
          { value: "offen", label: `Offenes Ticket · ${open.length}` },
          { value: "vergangen", label: `Vergangene · ${past.length}` },
        ]}
        onChange={onTabChange}
      />
      {shown.length ? (
        <div className="grid gap-3">
          {shown.map((t) => (
            <TicketCard key={t.id} ticket={t} />
          ))}
        </div>
      ) : (
        <p className="rounded-2xl bg-sa-card/60 py-10 text-center text-[14px] text-sa-muted">
          {tab === "offen" ? "Kein offener Vorfall." : "Keine vergangenen Tickets."}
        </p>
      )}
    </section>
  );
}
