import { Link, useRouterState } from "@tanstack/react-router";
import { Building2, Cpu, Inbox, LayoutGrid, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { CURRENT_USER } from "@/domain/demo-data";
import { MINUTE, TEAM_LABEL, formatDay, formatTime } from "@/domain/format";
import { isOpen } from "@/features/tickets/rules";
import { useSensarbio } from "@/domain/store";

import { Avatar } from "@/ui/primitives";

const NAV = [
  { to: "/", label: "Übersicht", icon: LayoutGrid },
  { to: "/apartments", label: "Apartments", icon: Building2 },
  { to: "/tickets", label: "Tickets", icon: Inbox },
  { to: "/devices", label: "Geräte", icon: Cpu },
] as const;

/** Navigation oben, damit Seiten wie die Ticket-Inbox die volle Breite bekommen. */
export function AppShell({ children }: { children: ReactNode }) {
  const { state, dispatch } = useSensarbio();
  const openTickets = state.tickets.filter(isOpen).length;
  const fullBleed = useRouterState({ select: (s) => s.location.pathname.startsWith("/tickets") });

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-30 flex h-14 items-center gap-7 border-b border-sa-line bg-white px-5">
        <Link to="/" search={{ city: undefined }} className="flex items-center gap-2.5" aria-label="sensarbio by arbio">
          <img src="/logo-mark.svg" alt="" width={30} height={30} className="size-[30px] shrink-0" />
          <div>
            <div className="text-[19px] font-semibold leading-none tracking-[-0.04em] text-sa-brand">sensarbio</div>
            <div className="mt-1 text-[9px] font-medium tracking-[0.12em] text-sa-muted">by arbio</div>
          </div>
        </Link>

        <nav className="flex gap-0.5 text-[13px]">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/", includeSearch: false }}
              className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sa-muted transition-colors hover:text-sa-ink data-[status=active]:bg-sa-chip data-[status=active]:font-medium data-[status=active]:text-sa-ink"
            >
              <Icon className="size-[15px]" strokeWidth={1.7} />
              {label}
              {to === "/tickets" && openTickets > 0 && (
                <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-sa-brand px-1.5 text-[11px] font-semibold text-sa-accent">
                  {openTickets}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-4 text-[13px]">
          <div className="flex items-center gap-1.5" title="Demo-Uhr">
            <span className="font-mono text-[10px] tracking-wide text-sa-muted uppercase">Demo</span>
            <span className="ml-1">
              <span className="text-sa-muted">{formatDay(state.now).split(",")[0]}</span> {formatTime(state.now)}
            </span>
            <button
              type="button"
              onClick={() => dispatch({ type: "advance", ms: 15 * MINUTE })}
              className="rounded-full bg-sa-chip px-2 py-0.5 hover:bg-sa-line"
            >
              +15′
            </button>
            <button
              type="button"
              onClick={() => dispatch({ type: "reset" })}
              title="Demo zurücksetzen"
              className="rounded-full p-1 text-sa-muted hover:bg-sa-chip hover:text-sa-ink"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
          <span className="h-5 w-px bg-sa-line" />
          <span className="flex items-center gap-2" title={`${CURRENT_USER.name} · ${TEAM_LABEL[CURRENT_USER.team]}`}>
            <Avatar name={CURRENT_USER.name} className="size-7 text-[10px]" />
            <span className="leading-tight">
              {CURRENT_USER.name}
              <span className="block text-[11px] text-sa-muted">{TEAM_LABEL[CURRENT_USER.team]}</span>
            </span>
          </span>
        </div>
      </header>
      {fullBleed ? (
        <main className="h-[calc(100svh-3.5rem)] p-3">{children}</main>
      ) : (
        <main className="px-10 py-7">
          <div className="mx-auto max-w-[1800px]">{children}</div>
        </main>
      )}
    </div>
  );
}
