import type { ConditionFilter, ListFilters } from "@/domain/search";
import type { ApartmentView } from "@/domain/store";
import type { City } from "@/domain/types";
import { matchesConditionFilter } from "@/features/apartments/condition";
import { Segmented } from "@/ui/primitives";

export function filterApartments(apartments: ApartmentView[], f: ListFilters) {
  return apartments.filter((a) => (!f.city || a.city === f.city) && (!f.zustand || matchesConditionFilter(a, f.zustand)));
}

export function ApartmentFilters({
  filters,
  onChange,
  withCondition = false,
}: {
  filters: ListFilters;
  onChange: (next: ListFilters) => void;
  withCondition?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        value={filters.city ?? "alle"}
        options={[
          { value: "alle", label: "Alle Städte" },
          { value: "Berlin", label: "Berlin" },
          { value: "Wien", label: "Wien" },
        ]}
        onChange={(v) => onChange({ ...filters, city: v === "alle" ? undefined : (v as City) })}
      />
      {withCondition && (
        <Segmented
          value={filters.zustand ?? "alle"}
          options={[
            { value: "alle", label: "Alle" },
            { value: "stoerung", label: "Auffällig" },
            { value: "ok", label: "Ok" },
            { value: "pausiert", label: "Pausiert" },
          ]}
          onChange={(v) => onChange({ ...filters, zustand: v === "alle" ? undefined : (v as ConditionFilter) })}
        />
      )}
    </div>
  );
}
