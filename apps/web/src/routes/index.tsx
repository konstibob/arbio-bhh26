import { Link, createFileRoute } from "@tanstack/react-router";
import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { useNow } from "@/domain/live";
import { sensorHealth } from "@/features/devices/sensor-health";
import { SensorIndicator, SensorRefreshButton, SensorStatus } from "@/features/devices/sensor-status";
import { useWorkflowThresholds } from "@/features/workflows/thresholds";
import { ArrowRight } from "lucide-react";

import { parseListFilters } from "@/domain/search";
import { useApartments, useI18n } from "@/domain/store";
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
  const { t } = useI18n();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const apartments = filterApartments(useApartments(), filters);
  const attention = apartments
    .filter(needsAttention)
    .sort((a, b) => TONE_ORDER[a.condition.tone] - TONE_ORDER[b.condition.tone]);
  const visible = [...new Set([...apartments.filter(a => a.live), ...attention])];
  const calmCount = apartments.length - visible.length;
  const sensors = useQuery(api.sensors.list);
  const thresholds = useWorkflowThresholds();
  const now = useNow();
  const unassigned = !filters.city ? (sensors ?? []).filter(s => !s.unitExternalId) : [];

  return (
    <>
      <PageHeader
        live={null}
        controls={<ApartmentFilters filters={filters} onChange={(next) => navigate({ search: { city: next.city } })} />}
        title={t("Übersicht", "Overview")}
      />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-3">
        {unassigned.map(s => {
          const health = sensorHealth(s, now, thresholds);
          return <article key={s._id} className="grid content-start gap-3.5 rounded-2xl bg-sa-card p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <SensorIndicator sending={health.sending} />
                <Link to="/devices" className="truncate text-[16px] leading-snug tracking-tight hover:underline">{s.name}</Link>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="rounded-full bg-sa-green-soft px-2 py-0.5 text-[11px] font-medium text-[#248448]">Live</span>
                <SensorRefreshButton hardwareId={s.hardwareId} size="sm" />
              </div>
            </div>
            <SensorStatus health={health} hardwareId={s.hardwareId} showIndicator={false} showRefresh={false} />
            <Link to="/devices" className="w-fit text-xs text-sa-muted hover:underline">
              {t("Wohnung zuordnen", "Assign apartment")}
            </Link>
          </article>;
        })}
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
          {t(
            `${calmCount} weitere ohne Auffälligkeiten · Alle Apartments`,
            `${calmCount} more with no issues · All apartments`,
          )}{" "}
          <ArrowRight className="size-3.5" />
        </Link>
      )}
    </>
  );
}
