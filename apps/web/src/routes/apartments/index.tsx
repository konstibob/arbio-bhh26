import { createFileRoute } from "@tanstack/react-router";

import { parseListFilters } from "@/domain/search";
import { useApartments } from "@/domain/store";
import { ApartmentFilters, filterApartments } from "@/features/apartments/apartment-filters";
import { ApartmentGrid } from "@/features/apartments/apartment-grid";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/apartments/")({
  validateSearch: parseListFilters,
  component: ApartmentsPage,
});

function ApartmentsPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const all = useApartments();
  const apartments = filterApartments(all, filters);

  return (
    <>
      <PageHeader
        controls={<ApartmentFilters filters={filters} withCondition onChange={(next) => navigate({ search: next })} />}
        title="Apartments"
        subtitle={apartments.length === all.length ? `${all.length} Apartments` : `${apartments.length} von ${all.length} Apartments`}
      />
      <ApartmentGrid apartments={apartments} from="apartments" filters={filters} />
    </>
  );
}
