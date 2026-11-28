import { Link } from "@tanstack/react-router";
import { Building2, Cpu, LayoutGrid, ListChecks, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { MINUTE, formatDay, formatTime } from "@/domain/format";
import { isOpen } from "@/features/tickets/rules";
import { useSensarbio } from "@/domain/store";

import { MonoLabel } from "@/ui/primitives";

const NAV = [
  { to: "/", label: "Übersicht", icon: LayoutGrid },
  { to: "/apartments", label: "Apartments", icon: Building2 },
  { to: "/tickets", label: "Tickets", icon: ListChecks },
  { to: "/devices", label: "Geräte", icon: Cpu },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { state, dispatch } = useSensarbio();
  const openTickets = state.tickets.filter(isOpen).length;

  return (
    <div className="grid min-h-svh grid-cols-[224px_1fr]">
      <aside className="sticky top-0 flex h-svh flex-col border-r border-white/60 bg-white/45 px-3 py-6 backdrop-blur-xl">
        <Link to="/" search={{ city: undefined }} className="flex items-center gap-2.5 px-3" aria-label="sensarbio by arbio">
          <img src="/logo-mark.svg" alt="" width={38} height={38} className="size-[38px] shrink-0" />
          <div>
            <div className="text-[23px] font-semibold leading-none tracking-[-0.045em] text-[#14352a]">
              sensarbio
            </div>
            <div className="mt-1.5 text-[10px] font-medium tracking-[0.12em] text-sa-muted">
              by <span className="text-[#14352a]">arbio</span>
            </div>
          </div>
        </Link>

        <nav className="mt-8 grid gap-0.5 text-[14px]">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              activeOptions={{ exact: to === "/", includeSearch: false }}
              className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sa-muted transition-colors hover:text-sa-ink data-[status=active]:bg-sa-chip data-[status=active]:text-sa-ink"
            >
              <Icon className="size-4" strokeWidth={1.6} />
              <span className="flex-1">{label}</span>
              {to === "/tickets" && openTickets > 0 && <span className="text-[12px] text-sa-muted">{openTickets}</span>}
            </Link>
          ))}
        </nav>

        <div className="mt-auto grid gap-3 border-t border-sa-line/80 px-3 pt-4 text-[13px]">
          <MonoLabel>Demo-Uhr</MonoLabel>
          <div className="flex items-center justify-between">
            <span>
              <span className="text-sa-muted">{formatDay(state.now).split(",")[0]}</span> {formatTime(state.now)}
            </span>
            <span className="flex gap-1">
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
                className="rounded-full px-1.5 text-sa-muted hover:bg-sa-chip hover:text-sa-ink"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </span>
          </div>
          <div className="flex items-center gap-2 pt-1 text-sa-muted">
            <span className="grid size-6 place-items-center rounded-full bg-sa-chip text-[10px] text-sa-ink">PM</span>
            Team Berlin
          </div>
        </div>
      </aside>
      <main className="min-w-0 bg-sa-bg/80 px-10 py-7">
        <div className="mx-auto max-w-[1800px]">{children}</div>
      </main>
    </div>
  );
}
