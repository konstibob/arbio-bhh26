import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@my-better-t-app/ui/components/dropdown-menu";
import { Link, useRouterState } from "@tanstack/react-router";
import { Building2, Check, ChevronDown, Cpu, Globe, Inbox, LayoutGrid, RotateCcw, SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { toast } from "sonner";

import { CURRENT_USER } from "@/domain/demo-data";
import { formatDay, formatTime } from "@/domain/format";
import { teamLabel } from "@/domain/i18n";
import { isOpen } from "@/features/tickets/rules";
import { useI18n, useSensarbio } from "@/domain/store";

import { Avatar } from "@/ui/primitives";

/** Navigation oben, damit Seiten wie die Ticket-Inbox die volle Breite bekommen. */
export function AppShell({ children }: { children: ReactNode }) {
  const { state, dispatch } = useSensarbio();
  const { lang, setLanguage, t } = useI18n();
  const openTickets = state.tickets.filter(isOpen).length;
  const fullBleed = useRouterState({ select: (s) => s.location.pathname.startsWith("/tickets") });

  const nav = [
    { to: "/" as const, label: t("Übersicht", "Overview"), icon: LayoutGrid },
    { to: "/apartments" as const, label: t("Apartments", "Apartments"), icon: Building2 },
    { to: "/tickets" as const, label: t("Tickets", "Tickets"), icon: Inbox },
    { to: "/devices" as const, label: t("Geräte", "Devices"), icon: Cpu },
    { to: "/workflows" as const, label: t("Workflows", "Workflows"), icon: SlidersHorizontal },
  ];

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
          {nav.map(({ to, label, icon: Icon }) => (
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
          <time className="tabular-nums text-sa-ink" dateTime={new Date(state.now).toISOString()}>
            <span className="text-sa-muted">{formatDay(state.now, lang).split(",")[0]}</span> {formatTime(state.now, lang)}
          </time>
          <span className="h-5 w-px bg-sa-line" />
          <DropdownMenu>
            <DropdownMenuTrigger className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-sa-bg focus-visible:outline-2 focus-visible:outline-sa-brand/40">
              <Avatar name={CURRENT_USER.name} className="size-7 text-[10px]" />
              <span className="leading-tight">
                {CURRENT_USER.name}
                <span className="block text-[11px] text-sa-muted">{teamLabel(CURRENT_USER.team, lang)}</span>
              </span>
              <ChevronDown className="size-3.5 text-sa-muted" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-56 rounded-xl border border-sa-line bg-white p-1.5 shadow-lg">
              <div className="px-2.5 py-2">
                <div className="text-[13px] font-medium text-sa-ink">{CURRENT_USER.name}</div>
                <div className="text-[11.5px] text-sa-muted">{teamLabel(CURRENT_USER.team, lang)} · Arbio</div>
              </div>
              <DropdownMenuSeparator className="my-1 bg-sa-line" />
              <DropdownMenuGroup>
                <DropdownMenuLabel className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-normal text-sa-muted">
                  <Globe className="size-3" />
                  {t("Sprache", "Language")}
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => {
                    setLanguage("de");
                    toast.success("Sprache: Deutsch");
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] text-sa-ink hover:bg-sa-bg"
                >
                  <span>Deutsch</span>
                  {lang === "de" && <Check className="size-3.5 text-sa-brand" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setLanguage("en");
                    toast.success("Language: English");
                  }}
                  className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] text-sa-ink hover:bg-sa-bg"
                >
                  <span>English</span>
                  {lang === "en" && <Check className="size-3.5 text-sa-brand" />}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator className="my-1 bg-sa-line" />
              <DropdownMenuItem
                onClick={() => {
                  dispatch({ type: "reset" });
                  toast.success(t("Ansicht zurückgesetzt", "View reset"));
                }}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-sa-muted hover:bg-sa-bg hover:text-sa-ink"
              >
                <RotateCcw className="size-3.5" />
                {t("Ansicht zurücksetzen", "Reset view")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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
