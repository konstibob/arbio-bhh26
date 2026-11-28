/**
 * Echte Daten aus Convex: in der App angelegte Wohnungen und Messungen der Geräte,
 * die einer Wohnung zugeordnet sind. Läuft auf der echten Uhr, nicht auf der Demo-Uhr.
 */
import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex/react";
import { useEffect, useMemo, useState } from "react";

import { DAY, HOUR } from "@/domain/format";
import type { Apartment, City, Measurement } from "@/domain/types";

export type UnitRow = FunctionReturnType<typeof api.units.list>[number];
export type LiveUnit = FunctionReturnType<typeof api.sensors.byUnit>[number];

export function useNow(intervalMs = 10_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * Wer senden kann, hat Internet: Messungen ohne `internetOk` zählen als erfolgreich.
 * Heartbeat ist der Empfang, weil das Gerät sich genau dann gemeldet hat.
 */
export function toMeasurements(unit: LiveUnit): Measurement[] {
  return unit.readings.map((r) => ({
    id: r._id,
    apartmentId: unit.unitExternalId,
    deviceId: r.sensorName,
    measuredAt: r.measuredAt,
    receivedAt: r.receivedAt,
    internetOk: r.internetOk ?? true,
    heartbeatAt: r.receivedAt,
  }));
}

export function isCity(city: string): city is City {
  return city === "Berlin" || city === "Wien";
}

/** In der App angelegte Wohnung im Format der Demo-Apartments. */
export function appApartment(unit: UnitRow & { city: City }, live: LiveUnit | undefined): Apartment {
  return {
    id: unit.externalId,
    ref: unit.ref,
    name: unit.name,
    building: unit.building,
    city: unit.city,
    occupancy: "leer",
    monitoringActive: !!live,
    deviceId: live?.sensors.map((s) => s.name).join(", ") ?? "",
    temperatureC: live?.readings.find((r) => r.temperatureC !== undefined)?.temperatureC ?? Number.NaN,
    guestWorksFromFlat: false,
  };
}

/** Grundlage für Übersicht und Apartment-Liste: letzte 24 Std. aller Wohnungen mit Gerät. */
export function useLiveData() {
  const now = useNow();
  // Fest ab Seitenaufruf und auf die Stunde gerundet, damit sich alle Seiten eine Abfrage teilen.
  const [since] = useState(() => Math.floor((Date.now() - DAY) / HOUR) * HOUR);
  const units = useQuery(api.units.list);
  const sensors = useQuery(api.sensors.list);
  const byUnit = useQuery(api.sensors.byUnit, { since });
  const live = useMemo(() => new Map((byUnit ?? []).map((u) => [u.unitExternalId, u])), [byUnit]);
  return { now, units, live, sensors };
}
