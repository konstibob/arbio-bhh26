import type { ListFilters, ListOrigin } from "@/domain/search";
import type { ApartmentView } from "@/domain/store";
import { TONE_ORDER } from "@/features/apartments/condition";
import { MonoLabel } from "@/ui/primitives";

import { ApartmentTile } from "./apartment-tile";

/** Alle Apartments als Kacheln, gruppiert nach Gebäude; Problemfälle innerhalb eines Gebäudes zuerst. */
export function ApartmentGrid({
  apartments,
  from,
  filters,
}: {
  apartments: ApartmentView[];
  from: ListOrigin;
  filters: ListFilters;
}) {
  const buildings = new Map<string, ApartmentView[]>();
  for (const a of apartments) buildings.set(a.building, [...(buildings.get(a.building) ?? []), a]);

  if (apartments.length === 0) {
    return <p className="py-16 text-center text-[14px] text-sa-muted">Keine Apartments für diese Filter.</p>;
  }

  return (
    <div className="grid gap-10">
      {[...buildings].map(([building, list]) => {
        const issues = list.filter((a) => a.condition.tone === "bad" || a.condition.tone === "warn").length;
        return (
          <section key={building}>
            <div className="mb-3 flex items-baseline gap-3">
              <h2 className="text-[17px] tracking-tight">{building}</h2>
              <MonoLabel>
                {list[0]!.city} · {list.length} {list.length === 1 ? "Apartment" : "Apartments"}
                {issues > 0 && <span className="text-sa-red"> · {issues} gestört</span>}
              </MonoLabel>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
              {[...list]
                .sort((x, y) => TONE_ORDER[x.condition.tone] - TONE_ORDER[y.condition.tone])
                .map((a) => (
                  <ApartmentTile key={a.id} apartment={a} from={from} filters={filters} />
                ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
