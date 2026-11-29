import { cn } from "@my-better-t-app/ui/lib/utils";

import { localizeTicketText, type Language } from "@/domain/i18n";
import type { GuestMessage, Priority, Ticket, TicketEvent } from "@/domain/types";

const PRIORITY_DOT: Record<Priority, string> = {
  P1: "bg-sa-red",
  P2: "bg-sa-amber",
  P3: "bg-sa-grey",
};

export function PriorityDot({ priority, className }: { priority: Priority; className?: string }) {
  return <span className={cn("size-[7px] shrink-0 rounded-full", PRIORITY_DOT[priority], className)} />;
}

/** Ereignisse wie "hat das Ticket übernommen" lesen sich mit vorangestellter Person. */
export function eventSentence(e: TicketEvent, lang: Language = "de") {
  const text = localizeTicketText(e.text, lang);
  const startsWithVerb =
    e.text.startsWith("hat ") ||
    text.startsWith("took ") ||
    text.startsWith("assigned ") ||
    text.startsWith("confirmed ");
  return e.by && startsWithVerb ? `${e.by} ${text}` : text;
}

export type FeedItem = { kind: "event"; at: number; event: TicketEvent } | { kind: "message"; at: number; message: GuestMessage };

/** Nachrichten und Ticketereignisse in einer Zeitleiste. */
export function feedFor(ticket: Ticket, messages: GuestMessage[]): FeedItem[] {
  return [
    ...ticket.events.map((event) => ({ kind: "event" as const, at: event.at, event })),
    ...messages.filter((m) => m.ticketId === ticket.id).map((message) => ({ kind: "message" as const, at: message.at, message })),
  ].sort((a, b) => a.at - b.at);
}

export function latestActivity(ticket: Ticket, messages: GuestMessage[], lang: Language = "de") {
  const last = feedFor(ticket, messages).at(-1)!;
  return { ...last, text: last.kind === "message" ? last.message.body : eventSentence(last.event, lang) };
}
