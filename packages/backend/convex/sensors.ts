/**
 * Echte Geräte: in der UI mit einem Namen registrieren, danach schickt das Gerät
 * seine Messungen per HTTP POST an die eigene URL (siehe `http.ts`).
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";

const DELETE_BATCH = 1000;

/** Fehlt nur in Tests; im Deployment setzt Convex die URL selbst. */
export function ingestUrl(sensor: Doc<"sensors">) {
  return `${process.env.CONVEX_SITE_URL ?? ""}/sensors/${sensor.ingestKey}`;
}

export const register = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Bitte einen Namen eingeben.");
    if (trimmed.length > 80) throw new Error("Der Name darf höchstens 80 Zeichen haben.");
    const ingestKey = crypto.randomUUID().replaceAll("-", "");
    const sensorId = await ctx.db.insert("sensors", { name: trimmed, ingestKey });
    return { sensorId, ingestUrl: ingestUrl((await ctx.db.get(sensorId))!) };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const sensors = await ctx.db.query("sensors").order("desc").collect();
    return Promise.all(
      sensors.map(async (sensor) => ({
        ...sensor,
        ingestUrl: ingestUrl(sensor),
        latest: await ctx.db
          .query("sensorReadings")
          .withIndex("by_sensor_measured", (q) => q.eq("sensorId", sensor._id))
          .order("desc")
          .first(),
      })),
    );
  },
});

export const readings = query({
  args: { sensorId: v.id("sensors"), limit: v.optional(v.number()) },
  handler: async (ctx, { sensorId, limit = 100 }) =>
    ctx.db
      .query("sensorReadings")
      .withIndex("by_sensor_measured", (q) => q.eq("sensorId", sensorId))
      .order("desc")
      .take(Math.min(Math.max(1, limit), 500)),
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
    await Promise.all(page.map((r) => ctx.db.delete(r._id)));
    if (page.length === DELETE_BATCH) await ctx.scheduler.runAfter(0, internal.sensors.deleteReadings, { sensorId });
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
      await ctx.db.insert("sensorReadings", { sensorId: sensor._id, receivedAt, ...reading });
      accepted++;
    }
    await ctx.db.patch(sensor._id, { lastSeenAt: receivedAt });
    return { sensor: sensor.name, accepted, duplicates };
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
