import { cityLabel } from "@/domain/i18n";
import type { ListFilters, ListOrigin } from "@/domain/search";
import { useI18n, type ApartmentView } from "@/domain/store";
import { TONE_ORDER, needsAttention } from "@/features/apartments/condition";
import { MonoLabel } from "@/ui/primitives";

import { ApartmentTile } from "./apartment-tile";

/** Alle Apartments als Kacheln, gruppiert in Stadt-Blöcken mit linker Gebäude-Spalte; Problemfälle zuerst. */
export function ApartmentGrid({
  apartments,
  from,
  filters,
}: {
  apartments: ApartmentView[];
  from: ListOrigin;
  filters: ListFilters;
}) {
  const { lang, t } = useI18n();
  if (apartments.length === 0) {
    return <p className="py-16 text-center text-[14px] text-sa-muted">{t("Keine Apartments für diese Filter.", "No apartments match these filters.")}</p>;
  }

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
        .map(([building, list]) => {
          const attention = list.filter(needsAttention).length;
          return {
            building,
            attention,
            list: [...list].sort(
              (x, y) =>
                Number(needsAttention(y)) - Number(needsAttention(x)) ||
                TONE_ORDER[x.condition.tone] - TONE_ORDER[y.condition.tone] ||
                x.name.localeCompare(y.name, "de"),
            ),
          };
        })
        .sort((a, b) => b.attention - a.attention || b.list.length - a.list.length || a.building.localeCompare(b.building, "de"));

      const cityApartments = buildings.flatMap((b) => b.list);
      const totalAttention = cityApartments.filter(needsAttention).length;
      const totalPaused = cityApartments.filter((a) => a.condition.status === "inaktiv").length;
      const totalOk = cityApartments.filter((a) => a.condition.status === "online" && !needsAttention(a)).length;

      return { city, buildings, totalApartments: cityApartments.length, totalAttention, totalOk, totalPaused };
    });

  return (
    <div className="grid gap-6">
      {cities.map(({ city, buildings, totalApartments, totalAttention, totalOk, totalPaused }) => (
        <section
          key={city}
          aria-label={city}
          className="overflow-hidden rounded-[20px] border border-[#dfdfd8] bg-[#eaeae5]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[#d9d9d2] bg-[#e4e4de] px-5 py-3.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h2 className="text-[19px] font-semibold tracking-tight text-sa-ink">{cityLabel(city, lang)}</h2>
              <MonoLabel>
                {totalApartments} {totalApartments === 1 ? "Apartment" : "Apartments"}
                {" · "}
                {buildings.length} {buildings.length === 1 ? t("Gebäude", "building") : t("Gebäude", "buildings")}
              </MonoLabel>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {totalAttention > 0 && (
                <span className="rounded-full bg-sa-red-soft px-2.5 py-0.5 text-[12px] font-medium text-[#c43d32]">
                  {totalAttention} {t("auffällig", totalAttention === 1 ? "issue" : "issues")}
                </span>
              )}
              {totalOk > 0 && (
                <span className="rounded-full bg-sa-green-soft px-2.5 py-0.5 text-[12px] font-medium text-[#248448]">
                  {totalOk} {t("ok", "OK")}
                </span>
              )}
              {totalPaused > 0 && (
                <span className="rounded-full bg-white/75 px-2.5 py-0.5 text-[12px] font-medium text-sa-muted">
                  {totalPaused} {t("pausiert", "paused")}
                </span>
              )}
            </div>
          </div>

          <div className="divide-y divide-[#dcdcd5]">
            {buildings.map(({ building, list, attention }) => (
              <div
                key={building}
                className="grid grid-cols-1 items-start gap-3 px-5 py-4 md:grid-cols-[164px_1fr] md:gap-5"
              >
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 md:flex-col md:gap-1 md:pt-1">
                  <h3 className="text-[15px] font-semibold tracking-tight text-sa-ink">{building}</h3>
                  <span className="text-[12px] text-sa-muted">
                    {list.length} {list.length === 1 ? "Apartment" : "Apartments"}
                  </span>
                  {attention > 0 && (
                    <span className="text-[12px] font-medium text-sa-red">
                      {attention} {t("auffällig", attention === 1 ? "issue" : "issues")}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
                  {list.map((a) => (
                    <ApartmentTile key={a.id} apartment={a} from={from} filters={filters} omitBuildingPrefix />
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
