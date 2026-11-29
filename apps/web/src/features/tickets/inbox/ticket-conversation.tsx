import { api } from "@my-better-t-app/backend/convex/_generated/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@my-better-t-app/ui/components/dropdown-menu";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useAction } from "convex/react";
import {
  Activity,
  ArrowRight,
  ArrowRightLeft,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Flag,
  Inbox,
  Loader2,
  Lock,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Square,
  User,
  Users,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { CURRENT_USER, EMPLOYEES, TICKET_GUESTS } from "@/domain/demo-data";
import { formatDuration, formatRelativeDay, formatTime } from "@/domain/format";
import { cityLabel, localeFor, localizeGuestStay, localizeTicketTitle, priorityLabel, teamLabel, type Language } from "@/domain/i18n";
import { useApartments, useI18n, useSensarbio } from "@/domain/store";
import type { Guest, Priority, Ticket, TicketEvent, TicketEventType } from "@/domain/types";
import {
  CONTROL_TESTS_REQUIRED,
  OWNER_TEAMS,
  closeBlockers,
  handoverPending,
  isOpen,
  nextWorkflow,
} from "@/features/tickets/rules";
import { Avatar } from "@/ui/primitives";

import { PriorityDot, eventSentence, feedFor, type FeedItem } from "./shared";
import { MAX_RECORDING_MS, appendTranscript, blobToWav24k, pickSupportedMimeType } from "./voice-recorder";

const ME = CURRENT_USER.name;

/** Rechte Seite der Inbox: Kopf mit Einstellungen, Verlauf, Antwortfeld. */
export function TicketConversation({ ticket }: { ticket: Ticket }) {
  const { state } = useSensarbio();
  const { lang, t } = useI18n();
  const guest = TICKET_GUESTS[ticket.id];
  return (
    <section className="flex min-h-0 min-w-0 flex-col">
      <ConversationHeader ticket={ticket} guest={guest} />
      <Feed ticket={ticket} guest={guest} />
      {isOpen(ticket) ? (
        <Composer ticket={ticket} guest={guest} />
      ) : (
        <div className="mx-6 mb-5 flex items-center gap-2 rounded-[10px] bg-[#eef5dc] px-4 py-3 text-[13px] text-sa-brand">
          <CircleCheck className="size-4" />
          {t("Abgeschlossen", "Closed")} {formatRelativeDay(ticket.closedAt!, state.now, lang)}
        </div>
      )}
    </section>
  );
}

// ─── Kopf ────────────────────────────────────────────────────────────────

function ConversationHeader({ ticket, guest }: { ticket: Ticket; guest?: Guest }) {
  const { state, dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  const apartment = useApartments().find((a) => a.id === ticket.apartmentId)!;
  const open = isOpen(ticket);
  const pending = handoverPending(ticket);
  const mine = pending && ticket.handover!.to === CURRENT_USER.team;
  const blockers = closeBlockers(ticket, lang);
  const act = (type: "accept" | "technician" | "guestInformed" | "close" | "takeOver") => dispatch({ type, ticketId: ticket.id });

  const primary = !open
    ? null
    : mine
      ? {
          icon: ArrowRightLeft,
          label: t("Übernehmen", "Take over"),
          onClick: () => act("takeOver"),
          disabled: false,
          title: t(
            `Übernahme für ${teamLabel(CURRENT_USER.team, lang)} bestätigen und selbst bearbeiten`,
            `Confirm handover for ${teamLabel(CURRENT_USER.team, lang)} and assign to yourself`,
          ),
        }
      : !ticket.technicianOrderedAt && (ticket.stage === "erkannt" || ticket.stage === "diagnose")
        ? {
            icon: Wrench,
            label: t("Technik beauftragen", "Dispatch technician"),
            onClick: () => act("technician"),
            disabled: false,
            title: t("Arbeitsauftrag, kein Teamwechsel", "Work order, no team change"),
          }
        : {
            icon: Check,
            label: t("Abschließen", "Close"),
            onClick: () => act("close"),
            disabled: blockers.length > 0,
            title: blockers.join(" · "),
          };

  return (
    <div className="border-b border-sa-line px-6 pt-4 pb-3.5">
      <div className="flex items-center gap-3">
        <h2 className="truncate text-[18px] font-semibold tracking-tight">
          {localizeTicketTitle(ticket.title, lang)} <span className="font-normal text-sa-muted/80">#{ticket.id}</span>
        </h2>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {primary && (
            <button
              type="button"
              onClick={primary.onClick}
              disabled={primary.disabled}
              title={primary.title}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sa-brand px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-sa-brand/90 disabled:cursor-not-allowed disabled:opacity-35"
            >
              <primary.icon className="size-4 text-sa-accent" />
              {primary.label}
            </button>
          )}
          {open && <MoreMenu ticket={ticket} />}
        </div>
      </div>

      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-sa-muted">
        {guest && (
          <>
            {guest.name} <Sep /> {guest.channel} <Sep />
          </>
        )}
        <Link
          to="/apartments/$apartmentId"
          params={{ apartmentId: apartment.id }}
          search={{ from: "tickets" }}
          className="text-sa-ink/70 hover:text-sa-brand hover:underline"
        >
          {apartment.name}
        </Link>
        <Sep /> {cityLabel(apartment.city, lang)}
        {guest && <> · {localizeGuestStay(guest.stay, lang)}</>}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <TeamMenu ticket={ticket} disabled={!open} />
        <AssigneeMenu ticket={ticket} disabled={!open} />
        <PriorityMenu ticket={ticket} disabled={!open} />
        {open && (
          <>
            <span className="mx-1 h-[18px] w-px bg-sa-line" />
            <WorkflowChip ticket={ticket} now={state.now} />
            <DueChip ticket={ticket} now={state.now} />
            <Link
              to="/apartments/$apartmentId"
              params={{ apartmentId: apartment.id }}
              search={{ from: "tickets" }}
              className={cn(
                CHIP,
                "hover:border-[#deded9] hover:bg-[#f8f8f6]",
                apartment.condition.tone === "bad" && "border-transparent bg-sa-red-soft text-[#a63c31] hover:border-transparent hover:bg-sa-red-soft/70",
                apartment.condition.tone === "warn" && "border-transparent bg-sa-amber-soft text-[#8a6419] hover:border-transparent hover:bg-sa-amber-soft/70",
              )}
              title={`${apartment.condition.detail} · ${t("Messungen im Apartment ansehen", "View readings in apartment")}`}
            >
              <Wifi className="size-[15px]" />
              {apartment.condition.label}
              {(ticket.stage === "einsatz" || ticket.stage === "pruefung") && (
                <span className="opacity-70">
                  · Tests {ticket.controlTestsPassed}/{CONTROL_TESTS_REQUIRED}
                </span>
              )}
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

function Sep() {
  return <span className="text-sa-grey">·</span>;
}

const CHIP =
  "inline-flex h-[30px] items-center gap-[7px] whitespace-nowrap rounded-lg border border-sa-line bg-white pr-2.5 pl-2 text-[12.5px] text-sa-ink";

function Chip({ className, title, children }: { className?: string; title?: string; children: ReactNode }) {
  return (
    <span className={cn(CHIP, className)} title={title}>
      {children}
    </span>
  );
}

/** Nächste automatische Regel: wann sie greift und an wen. */
function WorkflowChip({ ticket, now }: { ticket: Ticket; now: number }) {
  const { lang, t } = useI18n();
  const wf = nextWorkflow(ticket, lang);
  if (!wf) return null;
  const target = teamLabel(ticket.handover!.to, lang);
  const owner = teamLabel(ticket.responsibleTeam, lang);
  const title = wf.fired
    ? t(
        `${target} hat nicht bis ${formatTime(wf.at, lang)} übernommen. ${owner} bleibt zuständig.`,
        `${target} did not take over by ${formatTime(wf.at, lang)}. ${owner} remains responsible.`,
      )
    : t(
        `Übernimmt ${target} nicht bis ${formatTime(wf.at, lang)}, wird die Leitung automatisch informiert. ${owner} bleibt zuständig.${wf.isProposal ? " (Regelvorschlag)" : ""}`,
        `If ${target} does not take over by ${formatTime(wf.at, lang)}, leadership is notified automatically. ${owner} remains responsible.${wf.isProposal ? " (Proposed rule)" : ""}`,
      );
  return (
    <Chip
      className={wf.fired ? "border-transparent bg-sa-red-soft text-[#a63c31]" : "border-transparent bg-[#eef5dc] text-sa-brand"}
      title={title}
    >
      <Zap className="size-[15px]" />
      {formatTime(wf.at, lang)} {wf.label}
      {!wf.fired && <span className="opacity-60">· in {formatDuration(wf.at - now, lang)}</span>}
    </Chip>
  );
}

function DueChip({ ticket, now }: { ticket: Ticket; now: number }) {
  const { lang, t } = useI18n();
  const overdue = now > ticket.dueAt;
  const remaining = overdue
    ? t(`${formatDuration(now - ticket.dueAt, lang)} überfällig`, `${formatDuration(now - ticket.dueAt, lang)} overdue`)
    : t(`noch ${formatDuration(ticket.dueAt - now, lang)}`, `${formatDuration(ticket.dueAt - now, lang)} left`);
  return (
    <Chip
      className={overdue ? "border-transparent bg-sa-red-soft text-[#a63c31]" : "text-sa-ink/75"}
      title={t(
        `Behebung bis ${formatRelativeDay(ticket.dueAt, now, lang)}, ${remaining}. Neue Messungen verschieben die Frist nicht.`,
        `Resolve by ${formatRelativeDay(ticket.dueAt, now, lang)}, ${remaining}. New readings do not reset the deadline.`,
      )}
    >
      <Clock className="size-[15px]" />
      {t("Frist", "Due")} {formatRelativeDay(ticket.dueAt, now, lang)}
      {overdue && <span>· {t("überfällig", "overdue")}</span>}
    </Chip>
  );
}

// ─── Auswahlmenüs ───────────────────────────────────────────────────────

const MENU = "w-auto min-w-60 rounded-[10px] bg-white p-1 shadow-[0_12px_32px_rgba(20,53,42,0.12),0_2px_6px_rgba(0,0,0,0.05)] ring-sa-line";
const ITEM = "gap-2.5 rounded-[7px] px-2.5 py-[7px] text-[13px] text-sa-ink focus:bg-sa-bg";
const LABEL = "px-2.5 pt-2 pb-1 text-[10.5px] font-medium tracking-wide text-sa-muted uppercase";

function MenuChip({
  disabled,
  dashed,
  children,
  menu,
}: {
  disabled?: boolean;
  dashed?: boolean;
  children: ReactNode;
  menu: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        className={cn(
          CHIP,
          "cursor-pointer hover:border-[#deded9] hover:bg-[#f8f8f6] disabled:cursor-default disabled:hover:bg-white data-popup-open:border-[#cfd6cb] data-popup-open:bg-[#f8f8f6]",
          dashed && "border-dashed text-sa-muted",
        )}
      >
        {children}
        {!disabled && <ChevronDown className="-ml-0.5 size-3 text-sa-muted" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent className={MENU}>{menu}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function Selected({ on }: { on: boolean }) {
  return <Check className={cn("ml-auto size-4 text-sa-brand", !on && "invisible")} />;
}

function TeamMenu({ ticket, disabled }: { ticket: Ticket; disabled: boolean }) {
  const { dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  const pendingTo = handoverPending(ticket) ? ticket.handover!.to : undefined;
  return (
    <MenuChip
      disabled={disabled}
      menu={
        <DropdownMenuGroup>
          <DropdownMenuLabel className={LABEL}>Team</DropdownMenuLabel>
          {OWNER_TEAMS.map((team) => (
            <DropdownMenuItem key={team} className={ITEM} onClick={() => dispatch({ type: "team", ticketId: ticket.id, team })}>
              <Users className="size-4 text-sa-muted" />
              {teamLabel(team, lang)}
              {team === pendingTo && <span className="ml-auto pl-3 text-[11.5px] text-sa-muted">{t("angefragt", "requested")}</span>}
              {team !== pendingTo && <Selected on={team === ticket.responsibleTeam} />}
            </DropdownMenuItem>
          ))}
          <p className="max-w-64 px-2.5 pt-1.5 pb-2 text-[11.5px] leading-snug text-sa-muted">
            {t(
              `Anderes Team = Übergabe anfragen. Bis zur Annahme bleibt ${teamLabel(ticket.responsibleTeam, lang)} zuständig.`,
              `Different team = request handover. ${teamLabel(ticket.responsibleTeam, lang)} stays responsible until accepted.`,
            )}
          </p>
        </DropdownMenuGroup>
      }
    >
      <Users className="size-[15px]" />
      {teamLabel(ticket.responsibleTeam, lang)}
      {pendingTo && (
        <span className="flex items-center gap-1 text-sa-muted">
          <ArrowRight className="size-3" />
          {teamLabel(pendingTo, lang)}
        </span>
      )}
    </MenuChip>
  );
}

function AssigneeMenu({ ticket, disabled }: { ticket: Ticket; disabled: boolean }) {
  const { dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  const members = EMPLOYEES.filter((e) => e.team === ticket.responsibleTeam);
  const set = (assignee?: string) => dispatch({ type: "assign", ticketId: ticket.id, assignee });
  const canTake = members.some((m) => m.name === ME) && ticket.assignee !== ME;
  return (
    <MenuChip
      disabled={disabled}
      dashed={!ticket.assignee}
      menu={
        <>
          {canTake && (
            <>
              <DropdownMenuItem className={ITEM} onClick={() => set(ME)}>
                <Avatar name={ME} />
                {t("Mir zuweisen", "Assign to me")}
              </DropdownMenuItem>
              <DropdownMenuSeparator className="mx-1 my-1 bg-sa-line" />
            </>
          )}
          <DropdownMenuGroup>
            <DropdownMenuLabel className={LABEL}>{teamLabel(ticket.responsibleTeam, lang)}</DropdownMenuLabel>
            {members.map((m) => (
              <DropdownMenuItem key={m.name} className={ITEM} onClick={() => set(m.name)}>
                <Avatar name={m.name} />
                {m.name}
                <Selected on={ticket.assignee === m.name} />
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem className={ITEM} onClick={() => set(undefined)}>
              <Avatar />
              <span>
                {t("Niemand", "Unassigned")} <span className="text-sa-muted">· {t("Team bleibt zuständig", "team stays responsible")}</span>
              </span>
              <Selected on={!ticket.assignee} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </>
      }
    >
      {ticket.assignee ? (
        <>
          <Avatar name={ticket.assignee} className="size-[18px] text-[8px]" />
          {ticket.assignee}
        </>
      ) : (
        <>
          <User className="size-[15px]" />
          {t("Zuweisen", "Assign")}
        </>
      )}
    </MenuChip>
  );
}

const RESPONSE: Record<Language, Record<Priority, string>> = {
  de: { P1: "sofort", P2: "2 Std.", P3: "gleicher Tag" },
  en: { P1: "immediate", P2: "2h", P3: "same day" },
};

function PriorityMenu({ ticket, disabled }: { ticket: Ticket; disabled: boolean }) {
  const { dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  return (
    <MenuChip
      disabled={disabled}
      menu={
        <DropdownMenuGroup>
          <DropdownMenuLabel className={LABEL}>{t("Priorität · Reaktion", "Priority · Response")}</DropdownMenuLabel>
          {(["P1", "P2", "P3"] as const).map((p) => (
            <DropdownMenuItem key={p} className={ITEM} onClick={() => dispatch({ type: "priority", ticketId: ticket.id, priority: p })}>
              <PriorityDot priority={p} />
              {priorityLabel(p, lang)}
              <span className="ml-auto pl-4 text-[11.5px] text-sa-muted">{RESPONSE[lang][p]}</span>
              <Check className={cn("size-4 text-sa-brand", ticket.priority !== p && "invisible")} />
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      }
    >
      <PriorityDot priority={ticket.priority} />
      {priorityLabel(ticket.priority, lang)}
    </MenuChip>
  );
}

function MoreMenu({ ticket }: { ticket: Ticket }) {
  const { dispatch } = useSensarbio();
  const { lang, t } = useI18n();
  const id = ticket.id;
  const testing = ticket.stage === "einsatz" || ticket.stage === "pruefung";
  const blockers = closeBlockers(ticket, lang);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="grid size-8 cursor-pointer place-items-center rounded-lg text-sa-muted hover:bg-sa-bg hover:text-sa-ink data-popup-open:bg-sa-bg"
        title={t("Weitere Aktionen", "More actions")}
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={MENU}>
        {handoverPending(ticket) && (
          <DropdownMenuItem className={ITEM} onClick={() => dispatch({ type: "accept", ticketId: id })}>
            <ArrowRightLeft className="size-4 text-sa-muted" />
            {t(`Übernahme für ${teamLabel(ticket.handover!.to, lang)} bestätigen`, `Confirm handover for ${teamLabel(ticket.handover!.to, lang)}`)}
          </DropdownMenuItem>
        )}
        {!ticket.technicianOrderedAt && (
          <DropdownMenuItem className={ITEM} onClick={() => dispatch({ type: "technician", ticketId: id })}>
            <Wrench className="size-4 text-sa-muted" />
            {t("Technik beauftragen", "Dispatch technician")}
          </DropdownMenuItem>
        )}
        {testing && (
          <>
            <DropdownMenuItem className={ITEM} onClick={() => dispatch({ type: "controlTest", ticketId: id, ok: true })}>
              <CircleCheck className="size-4 text-sa-muted" />
              {t("Kontrolltest ok erfassen", "Record control test passed")}
            </DropdownMenuItem>
            <DropdownMenuItem className={ITEM} onClick={() => dispatch({ type: "controlTest", ticketId: id, ok: false })}>
              <Activity className="size-4 text-sa-muted" />
              {t("Kontrolltest fehlgeschlagen", "Record control test failed")}
            </DropdownMenuItem>
          </>
        )}
        {!ticket.guestInformedAt && (
          <DropdownMenuItem className={ITEM} onClick={() => dispatch({ type: "guestInformed", ticketId: id })}>
            <MessageCircle className="size-4 text-sa-muted" />
            {t("Gast über Behebung informiert", "Guest informed of resolution")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator className="mx-1 my-1 bg-sa-line" />
        <DropdownMenuItem className={ITEM} disabled={blockers.length > 0} onClick={() => dispatch({ type: "close", ticketId: id })}>
          <Check className="size-4 text-sa-muted" />
          <span>
            {t("Abschließen", "Close")}
            {blockers.length > 0 && <span className="block text-[11.5px] text-sa-muted">{blockers.join(" · ")}</span>}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Verlauf ────────────────────────────────────────────────────────────

const EVENT_ICON: Record<TicketEventType, LucideIcon> = {
  erstellt: Inbox,
  signal: Activity,
  uebergabe_angefragt: ArrowRightLeft,
  uebergabe_angenommen: ArrowRightLeft,
  eskaliert: Zap,
  technik_beauftragt: Wrench,
  gast_informiert: MessageCircle,
  kontrolltest: CircleCheck,
  prioritaet: Flag,
  zugewiesen: User,
  notiz: Lock,
  abgeschlossen: Check,
};

function Feed({ ticket, guest }: { ticket: Ticket; guest?: Guest }) {
  const { state } = useSensarbio();
  const { t } = useI18n();
  const [showOlder, setShowOlder] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const items = feedFor(ticket, state.messages);
  const today = new Date(state.now).toDateString();
  const reference = isOpen(ticket) ? today : new Date(items.at(-1)!.at).toDateString();
  const older = items.filter((i) => new Date(i.at).toDateString() !== reference);
  const shown = showOlder ? items : items.filter((i) => new Date(i.at).toDateString() === reference);

  useEffect(() => setShowOlder(false), [ticket.id]);
  useEffect(() => {
    if (ref.current && !showOlder) ref.current.scrollTop = ref.current.scrollHeight;
  }, [ticket.id, items.length, showOlder]);

  let lastDay = "";
  return (
    <div ref={ref} className="flex-1 overflow-y-auto px-6 pt-3 pb-6">
      <div className="mx-auto max-w-[820px]">
        {older.length > 0 && (
          <button
            type="button"
            onClick={() => setShowOlder((v) => !v)}
            className="mx-auto mt-1.5 block rounded-[7px] px-2.5 py-1 text-[12px] text-sa-muted hover:bg-sa-bg hover:text-sa-ink"
          >
            {showOlder
              ? t("Frühere Einträge ausblenden", "Hide earlier entries")
              : t(`${older.length} frühere Einträge anzeigen`, `Show ${older.length} earlier entries`)}
          </button>
        )}
        {shown.map((item, i) => {
          const day = new Date(item.at).toDateString();
          const divider = day !== lastDay;
          lastDay = day;
          return (
            <div key={`${item.kind}-${item.at}-${i}`}>
              {divider && <DayDivider at={item.at} today={today} />}
              <FeedEntry item={item} guest={guest} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DayDivider({ at, today }: { at: number; today: string }) {
  const { lang, t } = useI18n();
  const label =
    new Date(at).toDateString() === today
      ? t("Heute", "Today")
      : new Intl.DateTimeFormat(localeFor(lang), { weekday: "short", day: "numeric", month: "long" }).format(at);
  return (
    <div className="my-4 flex items-center gap-3 text-[11.5px] text-sa-muted/80 before:h-px before:flex-1 before:bg-sa-line after:h-px after:flex-1 after:bg-sa-line">
      {label}
    </div>
  );
}

function FeedEntry({ item, guest }: { item: FeedItem; guest?: Guest }) {
  const { lang, t } = useI18n();
  if (item.kind === "event") {
    return item.event.type === "notiz" ? <Note event={item.event} /> : <EventLine event={item.event} />;
  }
  const m = item.message;
  if (m.from === "gast") {
    return (
      <div className="mt-3.5 flex items-end gap-2.5">
        <Avatar name={guest?.name} />
        <div className="min-w-0">
          <Meta>
            <b className="font-medium text-sa-ink">{guest?.name}</b> {formatTime(m.at, lang)}
          </Meta>
          <div className="max-w-[640px] rounded-[14px] rounded-bl-[4px] bg-sa-bg px-[13px] py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap">
            {m.body}
          </div>
        </div>
      </div>
    );
  }
  const auto = m.from === "automatisch";
  return (
    <div className="mt-3.5 flex flex-col items-end">
      <Meta>
        {auto ? (
          <>
            <Zap className="size-3" /> {t("Automatisch", "Automatic")}
          </>
        ) : (
          <b className="font-medium text-sa-ink">{m.by}</b>
        )}{" "}
        {formatTime(m.at, lang)}
      </Meta>
      <div
        className={cn(
          "max-w-[640px] rounded-[14px] rounded-br-[4px] px-[13px] py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap",
          auto ? "border border-sa-line bg-white text-sa-ink/75" : "bg-sa-brand text-white",
        )}
      >
        {m.body}
      </div>
    </div>
  );
}

function Meta({ children }: { children: ReactNode }) {
  return <div className="mx-0.5 mb-1 flex items-center gap-1.5 text-[11.5px] text-sa-muted">{children}</div>;
}

function EventLine({ event }: { event: TicketEvent }) {
  const { lang } = useI18n();
  const Icon = EVENT_ICON[event.type];
  const sentence = eventSentence(event, lang);
  const leadsWithName = !!event.by && sentence.startsWith(event.by);
  return (
    <div className="mt-2.5 ml-0.5 flex items-start gap-2 text-[12px] leading-[22px] text-sa-muted">
      <span
        className={cn(
          "grid size-[22px] shrink-0 place-items-center rounded-full border border-sa-line bg-white text-sa-ink/70",
          event.type === "eskaliert" && "border-transparent bg-sa-red-soft text-[#a63c31]",
          event.type === "abgeschlossen" && "border-transparent bg-sa-accent text-sa-brand",
        )}
      >
        <Icon className="size-[11px]" strokeWidth={2} />
      </span>
      <span>
        {leadsWithName ? (
          <>
            <b className="font-medium text-sa-ink">{event.by}</b>
            {sentence.slice(event.by!.length)}
          </>
        ) : (
          <>
            {sentence}
            {event.by && <span> · {event.by}</span>}
          </>
        )}
        <span className="ml-1.5 text-sa-muted/70">{formatTime(event.at, lang)}</span>
      </span>
    </div>
  );
}

function Note({ event }: { event: TicketEvent }) {
  const { lang, t } = useI18n();
  return (
    <div className="mt-3.5 ml-8 rounded-xl bg-sa-amber-soft px-[13px] py-2.5 text-[13.5px] leading-relaxed">
      <div className="mb-1 flex items-center gap-1.5 text-[11.5px] text-[#9a7a3c]">
        <Lock className="size-3" />
        <b className="font-medium">{event.by}</b> · {t("Interne Notiz", "Internal note")} · {formatTime(event.at, lang)}
      </div>
      <div className="whitespace-pre-wrap">{event.text}</div>
    </div>
  );
}

// ─── Antwortfeld ────────────────────────────────────────────────────────

function Composer({ ticket, guest }: { ticket: Ticket; guest?: Guest }) {
  const { dispatch, speechLanguage } = useSensarbio();
  const { t } = useI18n();
  const transcribe = useAction(api.speech.transcribe);
  const [mode, setMode] = useState<"reply" | "note">(guest ? "reply" : "note");
  const [text, setText] = useState("");
  const [voiceState, setVoiceState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const note = mode === "note";

  const cleanupRecording = (cancel: boolean) => {
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    if (cancel) {
      cancelledRef.current = true;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  };

  useEffect(() => {
    cleanupRecording(true);
    setVoiceState("idle");
    setElapsedSec(0);
    setMode(guest ? "reply" : "note");
    setText("");
  }, [ticket.id, guest]);

  useEffect(() => () => cleanupRecording(true), []);

  useEffect(() => {
    if (voiceState !== "recording") {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    return () => clearInterval(timer);
  }, [voiceState]);

  const startRecording = async () => {
    if (voiceState !== "idle") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      toast.error(t("Mikrofon-Aufnahme wird in diesem Browser nicht unterstützt.", "Microphone recording is not supported in this browser."));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      cancelledRef.current = false;
      chunksRef.current = [];
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = async () => {
        if (autoStopRef.current) {
          clearTimeout(autoStopRef.current);
          autoStopRef.current = null;
        }
        if (streamRef.current) {
          for (const track of streamRef.current.getTracks()) track.stop();
          streamRef.current = null;
        }
        recorderRef.current = null;

        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];

        if (blob.size === 0) {
          setVoiceState("idle");
          toast.error(t("Keine Audiodaten aufgenommen.", "No audio recorded."));
          return;
        }

        setVoiceState("transcribing");
        try {
          const wav = await blobToWav24k(blob);
          const result = await transcribe({
            audio: wav,
            contentType: "audio/wav",
            language: speechLanguage,
          });
          if (!result.ok) {
            toast.error(result.error);
          } else {
            setText((prev) => appendTranscript(prev, result.text));
            requestAnimationFrame(() => textareaRef.current?.focus());
          }
        } catch (err) {
          toast.error(err instanceof Error ? err.message : t("Spracherkennung fehlgeschlagen.", "Speech recognition failed."));
        } finally {
          setVoiceState("idle");
        }
      };

      recorder.start();
      setVoiceState("recording");
      autoStopRef.current = setTimeout(() => {
        if (recorderRef.current && recorderRef.current.state === "recording") {
          recorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch (err) {
      cleanupRecording(true);
      setVoiceState("idle");
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? t("Mikrofon-Zugriff wurde verweigert.", "Microphone access was denied.")
          : t("Mikrofon konnte nicht gestartet werden.", "Could not start microphone.");
      toast.error(msg);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state === "recording") {
      recorderRef.current.stop();
    }
  };

  const send = () => {
    const body = text.trim();
    if (!body) return;
    dispatch({ type: note ? "note" : "reply", ticketId: ticket.id, body });
    setText("");
  };

  const recordingClock = `0:${String(elapsedSec).padStart(2, "0")}`;

  return (
    <div
      className={cn(
        "mx-6 mb-4 rounded-xl border transition-colors focus-within:shadow-[0_0_0_3px_rgba(20,53,42,0.05)]",
        note ? "border-[#eedcb6] bg-sa-amber-soft" : "border-sa-line bg-white focus-within:border-[#cfd6cb]",
      )}
    >
      <div className="flex items-center gap-3.5 px-3.5 pt-2.5 text-[12.5px]">
        {guest && <ComposerTab on={!note} onClick={() => setMode("reply")} label={t("Antwort", "Reply")} />}
        <ComposerTab on={note} onClick={() => setMode("note")} label={t("Interne Notiz", "Internal note")} amber />
        <span className="ml-auto pb-1.5 text-[11.5px] text-sa-muted">
          {note ? t("nur intern sichtbar", "internal only") : `${t("an", "to")} ${guest!.name.split(" ")[0]} · ${guest!.channel}`}
        </span>
      </div>
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
        placeholder={note ? t("Notiz für das Team …", "Note for the team …") : t("Antwort schreiben …", "Write a reply …")}
        className="block h-14 w-full resize-none bg-transparent px-3.5 py-2 text-[13.5px] outline-none placeholder:text-sa-muted"
      />
      <div className="flex items-center gap-2 px-2.5 pb-2.5">
        {voiceState === "recording" ? (
          <button
            type="button"
            onClick={stopRecording}
            title={t("Aufnahme beenden und mit Gradium transkribieren", "Stop recording and transcribe with Gradium")}
            className="inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-lg bg-sa-red-soft px-2.5 text-[12.5px] font-medium text-[#a63c31] transition-colors hover:bg-sa-red-soft/80"
          >
            <span className="size-2 animate-pulse rounded-full bg-[#d14334]" />
            <span className="tabular-nums">{recordingClock}</span>
            <Square className="size-3 fill-current" />
            {t("Stopp", "Stop")}
          </button>
        ) : voiceState === "transcribing" ? (
          <span className="inline-flex h-[30px] items-center gap-1.5 rounded-lg border border-sa-line bg-sa-bg px-2.5 text-[12.5px] text-sa-muted">
            <Loader2 className="size-3.5 animate-spin" />
            {t("Transkribiere …", "Transcribing …")}
          </span>
        ) : (
          <button
            type="button"
            onClick={startRecording}
            title={t("Per Sprache diktieren (Gradium Speech-to-Text)", "Dictate by voice (Gradium Speech-to-Text)")}
            aria-label={t("Per Sprache diktieren", "Dictate by voice")}
            className="inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-lg border border-sa-line bg-white px-2.5 text-[12.5px] text-sa-muted transition-colors hover:border-[#cfd6cb] hover:bg-sa-bg hover:text-sa-ink"
          >
            <Mic className="size-3.5" />
            {t("Diktieren", "Dictate")}
          </button>
        )}
        <span className="ml-auto mr-1 text-[11px] text-sa-muted/70">⌘ ↵</span>
        <button
          type="button"
          onClick={send}
          disabled={!text.trim() || voiceState !== "idle"}
          className="inline-flex h-[30px] items-center gap-1.5 rounded-lg bg-sa-brand px-3 text-[13px] font-medium text-white hover:bg-sa-brand/90 disabled:cursor-default disabled:opacity-35"
        >
          {note ? t("Notiz speichern", "Save note") : t("Senden", "Send")} <ArrowRight className="size-3.5 text-sa-accent" />
        </button>
      </div>
    </div>
  );
}

function ComposerTab({ on, onClick, label, amber }: { on: boolean; onClick: () => void; label: string; amber?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "border-b-2 pb-1.5",
        on ? cn("font-medium text-sa-ink", amber ? "border-sa-amber" : "border-sa-brand") : "border-transparent text-sa-muted hover:text-sa-ink",
      )}
    >
      {label}
    </button>
  );
}
