import type { RangeKey } from "@/features/wlan/wlan";

import type { City } from "@/domain/types";

export type ListOrigin = "uebersicht" | "apartments" | "tickets";
export type ConditionFilter = "stoerung" | "ok" | "pausiert";

/** Filter der Listen. Werden an die Detailansicht weitergereicht, damit "Zurück" sie erhält. */
export interface ListFilters {
  city?: City;
  zustand?: ConditionFilter;
}

export interface DetailSearch extends ListFilters {
  from?: ListOrigin;
  range?: RangeKey;
  view?: "verlauf" | "messwerte";
  tickets?: "offen" | "vergangen";
}

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined;

export function parseListFilters(search: Record<string, unknown>): ListFilters {
  return {
    city: pick(search.city, ["Berlin", "Wien"] as const),
    zustand: pick(search.zustand, ["stoerung", "ok", "pausiert"] as const),
  };
}

export function parseDetailSearch(search: Record<string, unknown>): DetailSearch {
  return {
    ...parseListFilters(search),
    from: pick(search.from, ["uebersicht", "apartments", "tickets"] as const),
    range: pick(search.range, ["24h", "7d", "30d"] as const),
    view: pick(search.view, ["verlauf", "messwerte"] as const),
    tickets: pick(search.tickets, ["offen", "vergangen"] as const),
  };
}

export const ORIGIN_LABEL: Record<ListOrigin, string> = {
  uebersicht: "Übersicht",
  apartments: "Apartments",
  tickets: "Tickets",
};
