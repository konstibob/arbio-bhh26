import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { occupancyLabel } from "@/domain/i18n";
import type { ListFilters, ListOrigin } from "@/domain/search";
import { useI18n, type ApartmentView } from "@/domain/store";
import { ticketSummary } from "@/features/apartments/condition";
import { SensorIndicator, SensorRefreshButton, SensorStatus } from "@/features/devices/sensor-status";
import { DayStrip } from "@/ui/primitives";

export function ApartmentHealth({
  apartment,
  inlineHeader = false,
  hideRefresh = false,
}: {
  apartment: ApartmentView;
  inlineHeader?: boolean;
  hideRefresh?: boolean;
}) {
  const { t } = useI18n();
  if (!apartment.healthRows.length) return <span className="text-[13px] text-sa-muted">
    {apartment.live ? t("Sensordaten werden geladen …", "Loading sensor data …") : t("Kein Sensor zugeordnet", "No sensor assigned")}
  </span>;
  const singleInHeader = inlineHeader && apartment.healthRows.length === 1;
  return <div className="grid gap-2">
    {apartment.healthRows.map(row => <div key={row.id}>
      {apartment.healthRows.length > 1 && <div className="mb-1 text-xs text-sa-muted">{row.name}</div>}
      <SensorStatus
        health={row.health}
        hardwareId={row.hardwareId}
        demo={row.demo}
        showIndicator={!singleInHeader}
        showRefresh={!singleInHeader && !hideRefresh}
      />
    </div>)}
  </div>;
}

function shortName(name: string, building: string) {
  const prefix = `${building} `;
  if (name.toLowerCase().startsWith(prefix.toLowerCase())) {
    const rest = name.slice(prefix.length).trim();
    if (rest) return rest;
  }
  return name;
}

export function ApartmentTile({
  apartment: a,
  from,
  filters,
  omitBuildingPrefix = false,
}: {
  apartment: ApartmentView;
  from: ListOrigin;
  filters: ListFilters;
  omitBuildingPrefix?: boolean;
}) {
  const { lang } = useI18n();
  const badge = a.live ? "Live" : null;
  const single = a.healthRows.length === 1 ? a.healthRows[0] : undefined;
  const title = omitBuildingPrefix ? shortName(a.name, a.building) : a.name;
  return <article className="relative flex min-w-0 flex-col gap-3.5 rounded-2xl bg-sa-card p-4 transition-shadow hover:shadow-[0_8px_30px_-12px_rgba(0,0,0,0.12)]">
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {single && <SensorIndicator sending={single.health.sending} />}
        <Link to="/apartments/$apartmentId" params={{ apartmentId: a.id }} search={{ ...filters, from }}
          className="truncate text-[16px] leading-snug tracking-tight after:absolute after:inset-0 after:rounded-2xl hover:underline"
          title={a.name}>{title}</Link>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {badge && (
          <span className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-medium",
            a.live ? "bg-sa-green-soft text-[#248448]" : "bg-sa-bg text-sa-muted",
          )}>
            {badge}
          </span>
        )}
        {single && <SensorRefreshButton hardwareId={single.hardwareId} demo={single.demo} size="sm" />}
      </div>
    </div>
    <ApartmentHealth apartment={a} inlineHeader />
    <DayStrip cells={a.strip} />
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-sa-muted">
      {!a.createdInApp && <span>{occupancyLabel(a.occupancy, lang)}</span>}
      {a.openTicket && <span>#{a.openTicket.id} · {ticketSummary(a.openTicket, lang)}</span>}
    </div>
  </article>;
}
