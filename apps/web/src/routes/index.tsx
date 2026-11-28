import { Link, createFileRoute } from "@tanstack/react-router";
import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { useNow } from "@/domain/live";
import { sensorHealth } from "@/features/devices/sensor-health";
import { SensorStatus } from "@/features/devices/sensor-status";
import { ArrowRight } from "lucide-react";

import { parseListFilters } from "@/domain/search";
import { useApartments } from "@/domain/store";
import { ApartmentFilters, filterApartments } from "@/features/apartments/apartment-filters";
import { ApartmentTile } from "@/features/apartments/apartment-tile";
import { TONE_ORDER, needsAttention } from "@/features/apartments/condition";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>) => ({ city: parseListFilters(search).city }),
  component: OverviewPage,
});

/** Echte Sensoren und Apartments mit offenen Problemen. */
function OverviewPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const apartments = filterApartments(useApartments(), filters);
  const attention = apartments
    .filter(needsAttention)
    .sort((a, b) => TONE_ORDER[a.condition.tone] - TONE_ORDER[b.condition.tone]);
  const visible = [...new Set([...apartments.filter(a => a.live), ...attention])];
  const calmCount = apartments.length - visible.length;
  const sensors = useQuery(api.sensors.list);
  const now = useNow();
  const unassigned = !filters.city ? (sensors ?? []).filter(s => !s.unitExternalId) : [];

  return (
    <>
      <PageHeader
        live={null}
        controls={<ApartmentFilters filters={filters} onChange={(next) => navigate({ search: { city: next.city } })} />}
        title="Übersicht"
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3">
        {unassigned.map(s => <article key={s._id} className="grid content-start gap-3 rounded-2xl bg-sa-card p-4">
          <div className="flex items-baseline justify-between gap-2">
            <Link to="/devices" className="text-[17px] tracking-tight hover:underline">{s.name}</Link>
            <span className="text-xs text-sa-muted">Live</span>
          </div>
          <SensorStatus health={sensorHealth(s, now)} hardwareId={s.hardwareId} />
          <Link to="/devices" className="w-fit text-xs text-sa-muted hover:underline">Wohnung zuordnen</Link>
        </article>)}
        {visible.map((a) => (
          <ApartmentTile key={a.id} apartment={a} from="uebersicht" filters={filters} />
        ))}
      </div>

      {calmCount > 0 && (
        <Link
          to="/apartments"
          search={{ city: filters.city }}
          className="mt-6 inline-flex items-center gap-1.5 text-[14px] text-sa-muted hover:text-sa-ink"
        >
          {calmCount} weitere ohne Auffälligkeiten · Alle Apartments <ArrowRight className="size-3.5" />
        </Link>
      )}
    </>
  );
}
