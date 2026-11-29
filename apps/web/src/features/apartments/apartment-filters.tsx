import { cityLabel } from "@/domain/i18n";
import type { ConditionFilter, ListFilters } from "@/domain/search";
import { useI18n, type ApartmentView } from "@/domain/store";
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
  const { lang, t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        value={filters.city ?? "alle"}
        options={[
          { value: "alle", label: t("Alle Städte", "All cities") },
          { value: "Berlin", label: cityLabel("Berlin", lang) },
          { value: "Wien", label: cityLabel("Wien", lang) },
        ]}
        onChange={(v) => onChange({ ...filters, city: v === "alle" ? undefined : (v as City) })}
      />
      {withCondition && (
        <Segmented
          value={filters.zustand ?? "alle"}
          options={[
            { value: "alle", label: t("Alle", "All") },
            { value: "stoerung", label: t("Auffällig", "Issues") },
            { value: "ok", label: t("Ok", "OK") },
            { value: "pausiert", label: t("Pausiert", "Paused") },
          ]}
          onChange={(v) => onChange({ ...filters, zustand: v === "alle" ? undefined : (v as ConditionFilter) })}
        />
      )}
    </div>
  );
}
