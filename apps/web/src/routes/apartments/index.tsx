import { createFileRoute } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { parseListFilters } from "@/domain/search";
import { useApartments, useI18n } from "@/domain/store";
import { AddApartmentDialog } from "@/features/apartments/add-apartment-form";
import { ApartmentFilters, filterApartments } from "@/features/apartments/apartment-filters";
import { ApartmentGrid } from "@/features/apartments/apartment-grid";
import { PageHeader } from "@/ui/page";
import { Button } from "@/ui/primitives";

export const Route = createFileRoute("/apartments/")({
  validateSearch: parseListFilters,
  component: ApartmentsPage,
});

function ApartmentsPage() {
  const { t } = useI18n();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const all = useApartments();
  const apartments = filterApartments(all, filters);
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        controls={
          <>
            <ApartmentFilters filters={filters} withCondition onChange={(next) => navigate({ search: next })} />
            <Button variant="ghost" className="py-1" onClick={() => setAdding(true)}>
              <Plus className="size-3.5" /> {t("Apartment hinzufügen", "Add apartment")}
            </Button>
          </>
        }
        title="Apartments"
        subtitle={
          apartments.length === all.length
            ? `${all.length} Apartments`
            : t(`${apartments.length} von ${all.length} Apartments`, `${apartments.length} of ${all.length} apartments`)
        }
      />
      <AddApartmentDialog open={adding} onClose={() => setAdding(false)} />
      <ApartmentGrid apartments={apartments} from="apartments" filters={filters} />
    </>
  );
}
