import { createFileRoute } from "@tanstack/react-router";

import { useSensarbio } from "@/domain/store";
import { isOpen } from "@/features/tickets/rules";
import { TicketTable } from "@/features/tickets/ticket-table";
import { PageHeader } from "@/ui/page";
import { Segmented } from "@/ui/primitives";

type Status = "offen" | "abgeschlossen";

export const Route = createFileRoute("/tickets")({
  validateSearch: (search: Record<string, unknown>): { status?: Status } => ({
    status: search.status === "abgeschlossen" ? "abgeschlossen" : undefined,
  }),
  component: TicketsPage,
});

function TicketsPage() {
  const { status = "offen" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state } = useSensarbio();
  const open = state.tickets.filter(isOpen).sort((a, b) => a.priority.localeCompare(b.priority) || a.dueAt - b.dueAt);
  const closed = state.tickets.filter((t) => !isOpen(t)).sort((a, b) => b.closedAt! - a.closedAt!);

  return (
    <>
      <PageHeader
        controls={
          <Segmented
            value={status}
            options={[
              { value: "offen", label: `Offen · ${open.length}` },
              { value: "abgeschlossen", label: `Abgeschlossen · ${closed.length}` },
            ]}
            onChange={(v) => navigate({ search: { status: v === "offen" ? undefined : v } })}
          />
        }
        title={status === "offen" ? `${open.length} offene Tickets` : "Abgeschlossene Tickets"}
      />
      <TicketTable tickets={status === "offen" ? open : closed} />
    </>
  );
}
