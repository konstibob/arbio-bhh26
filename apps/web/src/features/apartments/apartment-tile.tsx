import { Link } from "@tanstack/react-router";
import { OCCUPANCY_LABEL } from "@/domain/format";
import type { ListFilters, ListOrigin } from "@/domain/search";
import type { ApartmentView } from "@/domain/store";
import { ticketSummary } from "@/features/apartments/condition";
import { SensorStatus } from "@/features/devices/sensor-status";
import { DayStrip } from "@/ui/primitives";

export function ApartmentHealth({ apartment }: { apartment: ApartmentView }) {
  if (!apartment.healthRows.length) return <span className="text-[13px] text-sa-muted">
    {apartment.live ? "Sensordaten werden geladen …" : "Kein Sensor zugeordnet"}
  </span>;
  return <div className="grid gap-2">
    {apartment.healthRows.map(row => <div key={row.id}>
      {apartment.healthRows.length > 1 && <div className="mb-1 text-xs text-sa-muted">{row.name}</div>}
      <SensorStatus health={row.health} hardwareId={row.hardwareId} demo={row.demo} />
    </div>)}
  </div>;
}

export function ApartmentTile({ apartment: a, from, filters }: {
  apartment: ApartmentView; from: ListOrigin; filters: ListFilters;
}) {
  return <article className="relative flex min-w-0 flex-col gap-3 rounded-2xl bg-sa-card p-4">
    <div className="flex items-baseline justify-between gap-2">
      <Link to="/apartments/$apartmentId" params={{ apartmentId: a.id }} search={{ ...filters, from }}
        className="text-[17px] leading-tight tracking-tight after:absolute after:inset-0 after:rounded-2xl hover:underline">{a.name}</Link>
      <span className="shrink-0 text-xs text-sa-muted">{a.live ? "Live" : !a.createdInApp && "Demo"}</span>
    </div>
    <ApartmentHealth apartment={a} />
    <DayStrip cells={a.strip} />
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs text-sa-muted">
      {!a.createdInApp && <span>{OCCUPANCY_LABEL[a.occupancy]}</span>}
      {a.openTicket && <span>#{a.openTicket.id} · {ticketSummary(a.openTicket)}</span>}
    </div>
  </article>;
}
