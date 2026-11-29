import { createFileRoute } from "@tanstack/react-router";

import { CURRENT_USER } from "@/domain/demo-data";
import { useI18n, useSensarbio } from "@/domain/store";
import type { Ticket } from "@/domain/types";
import { TicketConversation } from "@/features/tickets/inbox/ticket-conversation";
import { TicketList, type InboxTab } from "@/features/tickets/inbox/ticket-list";
import { isOpen } from "@/features/tickets/rules";

interface TicketsSearch {
  status?: "meine" | "abgeschlossen";
  id?: number;
}

export const Route = createFileRoute("/tickets")({
  validateSearch: (search: Record<string, unknown>): TicketsSearch => ({
    status: search.status === "meine" || search.status === "abgeschlossen" ? search.status : undefined,
    id: typeof search.id === "number" ? search.id : undefined,
  }),
  component: TicketsPage,
});

const byUrgency = (a: Ticket, b: Ticket) => a.priority.localeCompare(b.priority) || a.dueAt - b.dueAt;

/** Inbox: links die Fälle, rechts Verlauf und Einstellungen des gewählten Falls. */
function TicketsPage() {
  const { status, id } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { state } = useSensarbio();
  const { t } = useI18n();
  const tab: InboxTab = status ?? "offen";

  const open = state.tickets.filter(isOpen).sort(byUrgency);
  const lists: Record<InboxTab, Ticket[]> = {
    offen: open,
    meine: open.filter((t) => t.assignee === CURRENT_USER.name),
    abgeschlossen: state.tickets.filter((t) => !isOpen(t)).sort((a, b) => b.closedAt! - a.closedAt!),
  };
  const tickets = lists[tab];
  const selected = state.tickets.find((t) => t.id === id) ?? tickets[0];

  return (
    <div className="grid h-full grid-cols-[330px_1fr] overflow-hidden rounded-[14px] border border-sa-line bg-white">
      <TicketList
        tickets={tickets}
        tab={tab}
        counts={{ offen: lists.offen.length, meine: lists.meine.length, abgeschlossen: lists.abgeschlossen.length }}
        selectedId={selected?.id}
        onTab={(next) => navigate({ search: { status: next === "offen" ? undefined : next } })}
        onSelect={(next) => navigate({ search: (prev) => ({ ...prev, id: next }) })}
      />
      {selected ? (
        <TicketConversation ticket={selected} />
      ) : (
        <div className="grid place-items-center text-[13px] text-sa-muted">{t("Kein Ticket ausgewählt", "No ticket selected")}</div>
      )}
    </div>
  );
}
