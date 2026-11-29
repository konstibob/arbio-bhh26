import { cn } from "@my-better-t-app/ui/lib/utils";
import { Zap } from "lucide-react";

import { APARTMENTS, TICKET_GUESTS } from "@/domain/demo-data";
import { formatRelativeDay, formatTime } from "@/domain/format";
import { cityLabel, localizeTicketTitle } from "@/domain/i18n";
import { useI18n, useSensarbio } from "@/domain/store";
import type { Ticket } from "@/domain/types";
import { nextWorkflow } from "@/features/tickets/rules";
import { Avatar } from "@/ui/primitives";

import { PriorityDot, latestActivity } from "./shared";

export type InboxTab = "offen" | "meine" | "abgeschlossen";

export function TicketList({
  tickets,
  tab,
  counts,
  selectedId,
  onTab,
  onSelect,
}: {
  tickets: Ticket[];
  tab: InboxTab;
  counts: Record<InboxTab, number>;
  selectedId?: number;
  onTab: (tab: InboxTab) => void;
  onSelect: (id: number) => void;
}) {
  const { t } = useI18n();
  const tabs: { value: InboxTab; label: string }[] = [
    { value: "offen", label: t("Offen", "Open") },
    { value: "meine", label: t("Meine", "Mine") },
    { value: "abgeschlossen", label: t("Erledigt", "Done") },
  ];

  return (
    <section className="flex min-h-0 flex-col border-r border-sa-line">
      <div className="px-4 pt-4 pb-2.5">
        <h1 className="mb-3 text-[17px] font-semibold tracking-tight">Tickets</h1>
        <div className="flex gap-0.5 rounded-[9px] bg-sa-bg p-[3px] text-[12.5px]">
          {tabs.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => onTab(item.value)}
              className={cn(
                "flex-1 rounded-[7px] py-[5px] transition-colors",
                tab === item.value ? "bg-white font-medium text-sa-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]" : "text-sa-muted hover:text-sa-ink",
              )}
            >
              {item.label}
              <span className="ml-1 font-normal text-sa-muted">{counts[item.value]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {tickets.length === 0 && <p className="py-10 text-center text-[13px] text-sa-muted">{t("Keine Tickets", "No tickets")}</p>}
        {tickets.map((item) => (
          <TicketListItem key={item.id} ticket={item} selected={item.id === selectedId} onSelect={() => onSelect(item.id)} />
        ))}
      </div>
    </section>
  );
}

function TicketListItem({ ticket, selected, onSelect }: { ticket: Ticket; selected: boolean; onSelect: () => void }) {
  const { state } = useSensarbio();
  const { lang, t } = useI18n();
  const apartment = APARTMENTS.find((a) => a.id === ticket.apartmentId)!;
  const guest = TICKET_GUESTS[ticket.id];
  const last = latestActivity(ticket, state.messages, lang);
  const waiting = state.messages.filter((m) => m.ticketId === ticket.id).at(-1)?.from === "gast";
  const workflow = nextWorkflow(ticket, lang);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "relative mb-0.5 block w-full rounded-[10px] py-[11px] pr-3 pl-3.5 text-left",
        selected ? "bg-sa-bg before:absolute before:top-3 before:bottom-3 before:left-1 before:w-[3px] before:rounded-full before:bg-sa-brand" : "hover:bg-[#f8f8f6]",
      )}
    >
      <div className="flex items-center gap-2 text-[13px]">
        <span className="truncate font-semibold">{guest?.name ?? apartment.name}</span>
        {waiting && <span className="size-1.5 shrink-0 rounded-full bg-sa-brand" title={t("Gast wartet auf Antwort", "Guest waiting for reply")} />}
        <span className="ml-auto shrink-0 text-[11.5px] text-sa-muted">{formatRelativeDay(last.at, state.now, lang)}</span>
      </div>
      <div className="mt-[3px] flex items-center gap-[7px] text-[13px]">
        <PriorityDot priority={ticket.priority} />
        <span className="truncate">{localizeTicketTitle(ticket.title, lang)}</span>
      </div>
      <div className="mt-[3px] truncate text-[12.5px] text-sa-muted">{last.text}</div>
      <div className="mt-2 flex items-center gap-2 text-[11.5px] text-sa-muted">
        <span className="truncate">{guest ? apartment.name : apartment.building + ", " + cityLabel(apartment.city, lang)}</span>
        {workflow && (
          <span
            className={cn("flex shrink-0 items-center gap-0.5", workflow.fired ? "text-sa-red" : "text-sa-brand")}
            title={workflow.label}
          >
            <Zap className="size-3" />
            {formatTime(workflow.at, lang)}
          </span>
        )}
        <Avatar name={ticket.assignee} className="ml-auto size-[18px] text-[8px]" />
      </div>
    </button>
  );
}
