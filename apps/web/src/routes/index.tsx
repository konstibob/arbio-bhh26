import { Link, createFileRoute } from "@tanstack/react-router";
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

/** Übersicht = nur was Aufmerksamkeit braucht. Alle Apartments stehen unter /apartments. */
function OverviewPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const apartments = filterApartments(useApartments(), filters);
  const attention = apartments
    .filter(needsAttention)
    .sort((a, b) => TONE_ORDER[a.condition.tone] - TONE_ORDER[b.condition.tone]);
  const calmCount = apartments.length - attention.length;

  return (
    <>
      <PageHeader
        controls={<ApartmentFilters filters={filters} onChange={(next) => navigate({ search: { city: next.city } })} />}
        title={
          attention.length === 0
            ? "Alle Apartments laufen normal."
            : `${attention.length} von ${apartments.length} Apartments brauchen Aufmerksamkeit.`
        }
      />

      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
        {attention.map((a) => (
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
