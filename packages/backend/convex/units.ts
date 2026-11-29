/** Wohnungen: aus dem Datenpaket importiert oder in der Web-App angelegt. */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { defaultProviderForUnit } from "./lib/providerStatusHelpers";
import propertiesJson from "../../../data/arbio-bbh-2026/data/properties.json";
import unitsJson from "../../../data/arbio-bbh-2026/data/units.json";

export const city = v.union(v.literal("Berlin"), v.literal("Wien"));
const COUNTRY = { Berlin: "DE", Wien: "AT" } as const;

interface RawLayer {
  pmsId: string;
  idReference: string;
  parent: string | null;
  city?: string;
  country?: string;
  profile?: { name?: string; address?: { fullAddress: string } | null };
}

interface RawUnit {
  resourceId: string;
  idReference: string;
  parent: string;
  maxOccupancy: number;
  profile: {
    name: string;
    unitType: string;
    wifiDetails: { ssid: string; password: string; routerLocation: string | null; instructions: string | null } | null;
  };
}

const rawLayers = propertiesJson as RawLayer[];
const rawUnits = unitsJson as RawUnit[];
const orUndefined = <T>(value: T | null | undefined) => value ?? undefined;

const randomHex = (length: number) => crypto.randomUUID().replaceAll("-", "").slice(0, length);

/** Legt fehlende Demo-Wohnungen aus dem Datenpaket idempotent an (lässt Sensoren & eigene Wohnungen unberührt). */
export const ensureDemoUnits = mutation({
  args: {},
  handler: async (ctx) => {
    const layerByPmsId = new Map(rawLayers.map((l) => [l.pmsId, l]));
    let inserted = 0;
    for (const u of rawUnits) {
      const existing = await ctx.db
        .query("units")
        .withIndex("by_external_id", (q) => q.eq("externalId", u.resourceId))
        .unique();
      if (existing) continue;
      const building = layerByPmsId.get(u.parent)!;
      const property = layerByPmsId.get(building.parent!)!;
      const unitCity = layerByPmsId.get(property.parent!)!;
      const wifi = u.profile.wifiDetails;
      await ctx.db.insert("units", {
        externalId: u.resourceId,
        ref: u.idReference,
        name: u.profile.name,
        unitType: u.profile.unitType,
        propertyName: property.profile?.name ?? property.idReference,
        buildingRef: building.idReference,
        address: property.profile?.address?.fullAddress ?? "",
        city: unitCity.city!,
        country: unitCity.country!,
        maxOccupancy: u.maxOccupancy,
        internetProvider: defaultProviderForUnit(unitCity.city!, `${u.resourceId}-${u.profile.name}`),
        wifi: wifi
          ? {
              ssid: wifi.ssid,
              password: wifi.password,
              routerLocation: orUndefined(wifi.routerLocation),
              instructions: orUndefined(wifi.instructions),
            }
          : undefined,
      });
      inserted++;
    }
    return { inserted };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const units = await ctx.db.query("units").collect();
    return units
      .map((u) => ({
        externalId: u.externalId,
        ref: u.ref,
        name: u.name,
        building: u.propertyName,
        city: u.city,
        address: u.address,
        internetProvider: u.internetProvider,
        createdInApp: u.createdInApp ?? false,
      }))
      .sort((a, b) => a.city.localeCompare(b.city) || a.building.localeCompare(b.building) || a.name.localeCompare(b.name));
  },
});

export const create = mutation({
  args: { name: v.string(), city, building: v.string(), address: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    const building = args.building.trim();
    if (!name) throw new Error("Bitte einen Namen eingeben.");
    if (!building) throw new Error("Bitte ein Gebäude eingeben.");
    if (name.length > 80 || building.length > 80) throw new Error("Name und Gebäude dürfen höchstens 80 Zeichen haben.");

    const externalId = `unt-app-${randomHex(12)}`;
    const ref = `APP-${randomHex(4).toUpperCase()}`;
    await ctx.db.insert("units", {
      externalId,
      ref,
      name,
      unitType: "apartment",
      propertyName: building,
      buildingRef: building,
      address: args.address?.trim() ?? "",
      city: args.city,
      country: COUNTRY[args.city],
      maxOccupancy: 2,
      createdInApp: true,
    });
    return { externalId, ref };
  },
});

/** Nur in der App angelegte Wohnungen; zugeordnete Geräte werden frei. */
export const remove = mutation({
  args: { externalId: v.string() },
  handler: async (ctx, { externalId }) => {
    const unit = await ctx.db
      .query("units")
      .withIndex("by_external_id", (q) => q.eq("externalId", externalId))
      .unique();
    if (!unit) return;
    if (!unit.createdInApp) throw new Error("Wohnungen aus dem Datenpaket können nicht gelöscht werden.");
    for (const sensor of await ctx.db
      .query("sensors")
      .withIndex("by_unit", (q) => q.eq("unitExternalId", externalId))
      .collect()) {
      await ctx.db.patch(sensor._id, { unitExternalId: undefined });
    }
    await ctx.db.delete(unit._id);
  },
});
