/**
 * Echte Geräte: in der UI mit einem Namen registrieren, danach schickt das Gerät
 * seine Messungen per HTTP POST an die eigene URL (siehe `http.ts`).
 */
import { v } from "convex/values";
import { effectiveOffset, temperatureForDisplay } from "./lib/temperature";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";

const DELETE_BATCH = 1000;
/** Obergrenze je Wohnung und Abfrage; 30 Tage alle 3 Minuten sind 14 400 Messungen. */
const MAX_UNIT_READINGS = 15_000;

function unitByExternalId(ctx: QueryCtx, externalId: string) {
  return ctx.db
    .query("units")
    .withIndex("by_external_id", (q) => q.eq("externalId", externalId))
    .unique();
}

async function checkUnit(ctx: QueryCtx, externalId: string | undefined) {
  if (externalId !== undefined && !(await unitByExternalId(ctx, externalId))) throw new Error("Wohnung nicht gefunden.");
}

/** Fehlt nur in Tests; im Deployment setzt Convex die URL selbst. */
export function ingestUrl(sensor: Doc<"sensors">) {
  return `${process.env.CONVEX_SITE_URL ?? ""}/sensors/${sensor.ingestKey}`;
}

export const register = mutation({
  args: { name: v.string(), unitExternalId: v.optional(v.string()) },
  handler: async (ctx, { name, unitExternalId }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Bitte einen Namen eingeben.");
    if (trimmed.length > 80) throw new Error("Der Name darf höchstens 80 Zeichen haben.");
    await checkUnit(ctx, unitExternalId);
    const ingestKey = crypto.randomUUID().replaceAll("-", "");
    const sensorId = await ctx.db.insert("sensors", { name: trimmed, ingestKey, unitExternalId });
    return { sensorId, ingestUrl: ingestUrl((await ctx.db.get(sensorId))!) };
  },
});

/** DNS-SD discovery is performed on the operator's LAN. It never changes an assignment. */
export const foundNearby = mutation({
  args: {
    hardwareId: v.string(), fingerprint: v.optional(v.string()),
    lanTemperatureC: v.optional(v.number()), lanHumidityPct: v.optional(v.number()), lanRssi: v.optional(v.number()),
    observedAt: v.optional(v.number()),
    unitExternalId: v.optional(v.string()),
  },
  handler: async (ctx, { hardwareId, fingerprint, observedAt, unitExternalId, ...snapshot }) => {
    if (!/^[0-9a-f]{12}$/.test(hardwareId) || (fingerprint !== undefined && !/^[0-9a-f]{64}$/.test(fingerprint))) {
      throw new Error("Ungültige Sensoridentität.");
    }
    await checkUnit(ctx, unitExternalId);
    const existing = await ctx.db.query("sensors").withIndex("by_hardware_id", q => q.eq("hardwareId", hardwareId)).unique();
    if (existing?.fingerprint && fingerprint && existing.fingerprint !== fingerprint) {
      throw new Error("Der Geräteschlüssel hat sich geändert. Zuordnung vor dem erneuten Koppeln prüfen.");
    }
    if (observedAt !== undefined) {
      if (!existing || (existing.fingerprint && existing.fingerprint !== fingerprint)) throw new Error("Gerät erneut suchen.");
      if (!Number.isSafeInteger(observedAt) || observedAt <= 0 || observedAt > Date.now() + 60_000 ||
          snapshot.lanRssi === undefined || !Number.isFinite(snapshot.lanRssi)) throw new Error("Ungültiger WLAN-Abruf.");
      const previous = await ctx.db.query("sensorLanReadings")
        .withIndex("by_sensor_observed", q => q.eq("sensorId", existing._id).eq("observedAt", observedAt)).unique();
      if (previous) return existing._id;
      await ctx.db.insert("sensorLanReadings", {
        sensorId: existing._id, observedAt, rssi: snapshot.lanRssi,
        temperatureC: snapshot.lanTemperatureC, humidityPct: snapshot.lanHumidityPct,
      });
      // Ein langsamer Abruf darf gespeichert werden, aber keinen neueren Gerätestatus überschreiben.
      if (observedAt < (existing.discoveredAt ?? 0)) return existing._id;
    }
    if (unitExternalId !== undefined) {
      const unit = await ctx.db.query("units").withIndex("by_external_id", q => q.eq("externalId", unitExternalId)).unique();
      if (!unit) throw new Error("Unbekannte Wohnung.");
    }
    const update = {
      ...snapshot,
      discoveredAt: observedAt ?? Date.now(),
      ...(fingerprint ? { fingerprint } : {}),
      ...(unitExternalId !== undefined ? { unitExternalId } : {}),
    };
    if (existing) {
      await ctx.db.patch(existing._id, observedAt === undefined ? update : {
        ...update, lanTemperatureC: snapshot.lanTemperatureC, lanHumidityPct: snapshot.lanHumidityPct,
      });
      return existing._id;
    }
    return ctx.db.insert("sensors", {
      ...update, hardwareId, name: `Arbio ESP · ${hardwareId.slice(-6).toUpperCase()}`,
      ingestKey: crypto.randomUUID().replaceAll("-", ""),
    });
  },
});

export const claim = internalQuery({
  args: { hardwareId: v.string(), fingerprint: v.string() },
  handler: async (ctx, { hardwareId, fingerprint }) => {
    const sensor = await ctx.db.query("sensors").withIndex("by_hardware_id", q => q.eq("hardwareId", hardwareId)).unique();
    return sensor?.fingerprint === fingerprint ? sensor.ingestKey : null;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const sensors = await ctx.db.query("sensors").order("desc").collect();
    return Promise.all(
      sensors.map(async (sensor) => {
        const latest = await ctx.db.query("sensorReadings")
          .withIndex("by_sensor_measured", q => q.eq("sensorId", sensor._id)).order("desc").first();
        return {
          ...sensor,
          temperatureOffsetC: effectiveOffset(sensor),
          rawTemperatureC: sensor.lanTemperatureC !== undefined && (sensor.discoveredAt ?? 0) > (latest?.measuredAt ?? 0)
            ? sensor.lanTemperatureC : latest?.temperatureC ?? sensor.lanTemperatureC,
          lanTemperatureC: temperatureForDisplay(sensor.lanTemperatureC, sensor),
          ingestKey: sensor.hardwareId ? undefined : sensor.ingestKey,
          ingestUrl: sensor.hardwareId ? undefined : ingestUrl(sensor),
          unit: sensor.unitExternalId ? await unitByExternalId(ctx, sensor.unitExternalId) : null,
          latest: latest && { ...latest, temperatureC: temperatureForDisplay(latest.temperatureC, sensor) },
        };
      }),
    );
  },
});

/** Gerät einer Wohnung zuordnen; ohne `unitExternalId` wird es frei. Alte Messungen bleiben bei ihrer Wohnung. */
export const assign = mutation({
  args: { sensorId: v.id("sensors"), unitExternalId: v.optional(v.string()) },
  handler: async (ctx, { sensorId, unitExternalId }) => {
    await checkUnit(ctx, unitExternalId);
    await ctx.db.patch(sensorId, { unitExternalId });
  },
});

export const setTemperatureOffset = mutation({
  args: { sensorId: v.id("sensors"), offsetC: v.number() },
  handler: async (ctx, { sensorId, offsetC }) => {
    if (!Number.isSafeInteger(offsetC * 10)) throw new Error("Bitte Grad Celsius mit höchstens einer Nachkommastelle eingeben.");
    await ctx.db.patch(sensorId, { temperatureOffsetC: offsetC });
  },
});

/** Testmessung direkt über Convex erzeugen (funktioniert unabhängig von CORS/LAN-Zustand). */
export const sendTestReading = mutation({
  args: { sensorId: v.id("sensors") },
  handler: async (ctx, { sensorId }) => {
    const sensor = await ctx.db.get(sensorId);
    if (!sensor) throw new Error("Gerät nicht gefunden.");
    const now = Date.now();
    await ctx.db.insert("sensorReadings", {
      sensorId: sensor._id,
      unitExternalId: sensor.unitExternalId,
      measuredAt: now,
      receivedAt: now,
      internetOk: true,
      temperatureC: 21.4,
      extra: { humidityPct: 52, rssi: -58, test: true },
    });
    await ctx.db.patch(sensor._id, { lastSeenAt: now });
    return { ok: true, measuredAt: now };
  },
});

/**
 * Messungen je Wohnung mit zugeordnetem Gerät, ab `since`. Ohne `unitExternalId`
 * alle solchen Wohnungen (Übersicht), sonst nur die eine (Detailseite).
 */
export const byUnit = query({
  args: { since: v.number(), unitExternalId: v.optional(v.string()) },
  handler: async (ctx, { since, unitExternalId }) => {
    const all = await ctx.db.query("sensors").collect();
    const devices = new Map(all.map((s) => [s._id, s]));
    const sensors = all.filter((s) => s.unitExternalId !== undefined && (!unitExternalId || s.unitExternalId === unitExternalId));
    const units = [...new Set(sensors.map((s) => s.unitExternalId!))];
    return Promise.all(
      units.map(async (unit) => {
        const readings = await ctx.db
          .query("sensorReadings")
          .withIndex("by_unit_measured", (q) => q.eq("unitExternalId", unit).gte("measuredAt", since))
          .order("desc")
          .take(MAX_UNIT_READINGS);
        return {
          unitExternalId: unit,
          sensors: sensors.filter((s) => s.unitExternalId === unit).map((s) => ({ _id: s._id, name: s.name, lastSeenAt: s.lastSeenAt })),
          readings: readings.map((r) => ({
            _id: r._id,
            sensorName: devices.get(r.sensorId)?.name ?? "Gelöschtes Gerät",
            measuredAt: r.measuredAt,
            receivedAt: r.receivedAt,
            internetOk: r.internetOk,
            temperatureC: temperatureForDisplay(r.temperatureC, devices.get(r.sensorId)),
            humidityPct:
              typeof r.extra?.humidityPct === "number"
                ? r.extra.humidityPct
                : typeof r.extra?.humidity === "number"
                  ? r.extra.humidity
                  : undefined,
          })),
        };
      }),
    );
  },
});

export const readings = query({
  args: { sensorId: v.id("sensors"), limit: v.optional(v.number()), includeLan: v.optional(v.boolean()) },
  handler: async (ctx, { sensorId, limit = 100, includeLan = false }) => {
    const sensor = await ctx.db.get(sensorId);
    const count = Math.min(Math.max(1, limit), 500);
    const [uploads, direct] = await Promise.all([
      ctx.db.query("sensorReadings").withIndex("by_sensor_measured", q => q.eq("sensorId", sensorId)).order("desc").take(count),
      includeLan ? ctx.db.query("sensorLanReadings").withIndex("by_sensor_observed", q => q.eq("sensorId", sensorId)).order("desc").take(count) : [],
    ]);
    return [
      ...uploads.map(row => ({ ...row, source: "upload" as const, observedAt: undefined })),
      ...direct.map(row => ({
        ...row, source: "lan" as const, measuredAt: undefined, receivedAt: row._creationTime,
        internetOk: undefined, extra: { rssi: row.rssi, humidityPct: row.humidityPct },
      })),
    ].sort((a, b) => (b.measuredAt ?? b.observedAt) - (a.measuredAt ?? a.observedAt) || b.receivedAt - a.receivedAt)
      .slice(0, count).map(row => ({ ...row, temperatureC: temperatureForDisplay(row.temperatureC, sensor) }));
  },
});

export const remove = mutation({
  args: { sensorId: v.id("sensors") },
  handler: async (ctx, { sensorId }) => {
    await ctx.db.delete(sensorId);
    await ctx.scheduler.runAfter(0, internal.sensors.deleteReadings, { sensorId });
  },
});

/** Messungen eines gelöschten Geräts in Etappen entfernen. */
export const deleteReadings = internalMutation({
  args: { sensorId: v.id("sensors") },
  handler: async (ctx, { sensorId }) => {
    const page = await ctx.db
      .query("sensorReadings")
      .withIndex("by_sensor_measured", (q) => q.eq("sensorId", sensorId))
      .take(DELETE_BATCH);
    const direct = await ctx.db.query("sensorLanReadings")
      .withIndex("by_sensor_observed", q => q.eq("sensorId", sensorId)).take(DELETE_BATCH);
    await Promise.all([...page, ...direct].map(r => ctx.db.delete(r._id)));
    if (page.length === DELETE_BATCH || direct.length === DELETE_BATCH)
      await ctx.scheduler.runAfter(0, internal.sensors.deleteReadings, { sensorId });
  },
});

/** Speichert Messungen, die über die Empfangs-URL eingegangen sind. */
export const ingest = internalMutation({
  args: {
    ingestKey: v.string(),
    receivedAt: v.number(),
    readings: v.array(
      v.object({
        measuredAt: v.number(),
        hasDeviceTime: v.boolean(),
        internetOk: v.optional(v.boolean()),
        temperatureC: v.optional(v.number()),
        extra: v.optional(v.record(v.string(), v.union(v.number(), v.boolean(), v.string()))),
      }),
    ),
  },
  handler: async (ctx, { ingestKey, receivedAt, readings }) => {
    const sensor = await ctx.db
      .query("sensors")
      .withIndex("by_ingest_key", (q) => q.eq("ingestKey", ingestKey))
      .unique();
    if (!sensor) return null;

    let accepted = 0;
    let duplicates = 0;
    for (const { hasDeviceTime, ...reading } of readings) {
      // Wiederholt gesendete Puffer-Messungen erkennt man nur an der Gerätezeit.
      if (hasDeviceTime) {
        const existing = await ctx.db
          .query("sensorReadings")
          .withIndex("by_sensor_measured", (q) => q.eq("sensorId", sensor._id).eq("measuredAt", reading.measuredAt))
          .first();
        if (existing) {
          duplicates++;
          continue;
        }
      }
      await ctx.db.insert("sensorReadings", { sensorId: sensor._id, unitExternalId: sensor.unitExternalId, receivedAt, ...reading });
      accepted++;
    }
    await ctx.db.patch(sensor._id, { lastSeenAt: receivedAt });
    return { sensor: sensor.name, accepted, duplicates, offsetC: effectiveOffset(sensor) };
  },
});

export const describe = internalQuery({
  args: { ingestKey: v.string() },
  handler: async (ctx, { ingestKey }) => {
    const sensor = await ctx.db
      .query("sensors")
      .withIndex("by_ingest_key", (q) => q.eq("ingestKey", ingestKey))
      .unique();
    return sensor ? { name: sensor.name, lastSeenAt: sensor.lastSeenAt ?? null } : null;
  },
});
