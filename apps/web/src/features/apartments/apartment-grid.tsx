import type { ListFilters, ListOrigin } from "@/domain/search";
import type { ApartmentView } from "@/domain/store";
import { TONE_ORDER } from "@/features/apartments/condition";
import { MonoLabel } from "@/ui/primitives";

import { ApartmentTile } from "./apartment-tile";

/** Alle Apartments als Kacheln, gruppiert nach Stadt und Gebäude; Problemfälle zuerst. */
export function ApartmentGrid({
  apartments,
  from,
  filters,
}: {
  apartments: ApartmentView[];
  from: ListOrigin;
  filters: ListFilters;
}) {
  if (apartments.length === 0) {
    return <p className="py-16 text-center text-[14px] text-sa-muted">Keine Apartments für diese Filter.</p>;
  }

  const countIssues = (list: ApartmentView[]) =>
    list.filter((a) => a.condition.tone === "bad" || a.condition.tone === "warn").length;

  const byCity = new Map<string, Map<string, ApartmentView[]>>();
  for (const a of apartments) {
    let buildings = byCity.get(a.city);
    if (!buildings) {
      buildings = new Map();
      byCity.set(a.city, buildings);
    }
    const list = buildings.get(a.building);
    if (list) list.push(a);
    else buildings.set(a.building, [a]);
  }

  const cities = [...byCity.entries()]
    .sort(([cityA], [cityB]) => cityA.localeCompare(cityB, "de"))
    .map(([city, buildingMap]) => {
      const buildings = [...buildingMap.entries()]
        .map(([building, list]) => ({
          building,
          issues: countIssues(list),
          list: [...list].sort(
            (x, y) => TONE_ORDER[x.condition.tone] - TONE_ORDER[y.condition.tone] || x.name.localeCompare(y.name, "de"),
          ),
        }))
        .sort((a, b) => b.issues - a.issues || b.list.length - a.list.length || a.building.localeCompare(b.building, "de"));

      const totalApartments = buildings.reduce((sum, b) => sum + b.list.length, 0);
      const totalIssues = buildings.reduce((sum, b) => sum + b.issues, 0);
      return { city, buildings, totalApartments, totalIssues };
    });

  return (
    <div className="grid gap-12">
      {cities.map(({ city, buildings, totalApartments, totalIssues }) => (
        <section key={city} aria-label={city}>
          <div className="mb-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-sa-line pb-2.5">
            <h2 className="text-[22px] font-medium tracking-tight text-sa-ink">{city}</h2>
            <MonoLabel>
              {totalApartments} {totalApartments === 1 ? "Apartment" : "Apartments"}
              {" · "}
              {buildings.length} Gebäude
              {totalIssues > 0 && <span className="text-sa-red"> · {totalIssues} gestört</span>}
            </MonoLabel>
          </div>

          <div className="grid gap-7">
            {buildings.map(({ building, list, issues }) => (
              <div key={building}>
                <div className="mb-3 flex items-baseline gap-2.5">
                  <h3 className="text-[15px] font-medium tracking-tight text-sa-ink">{building}</h3>
                  <MonoLabel>
                    {list.length} {list.length === 1 ? "Apartment" : "Apartments"}
                    {issues > 0 && <span className="text-sa-red"> · {issues} gestört</span>}
                  </MonoLabel>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
                  {list.map((a) => (
                    <ApartmentTile key={a.id} apartment={a} from={from} filters={filters} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
