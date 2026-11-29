/**
 * Konfigurierbare Workflows (WLAN-Störung & Heizung) sowie eigene Reminder-/Eskalationsregeln.
 * Werden von `bun run seed` bewusst nicht überschrieben.
 */
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { escalationStep } from "./schema";

export interface WorkflowEscalation {
  id: string;
  label: string;
  trigger: string;
  afterMinutes: number;
  timing: "after_event" | "before_checkin";
  fromTeam: string;
  toTeam: string;
  active: boolean;
}

export interface WorkflowConfigData {
  key: "wlan" | "heating";
  active: boolean;
  thresholds: Record<string, number>;
  options: Record<string, string | boolean | number>;
  escalations: WorkflowEscalation[];
}

export const DEFAULT_WLAN_CONFIG: WorkflowConfigData = {
  key: "wlan",
  active: true,
  thresholds: {
    measurementIntervalMin: 3,
    consecutiveFailures: 3,
    heartbeatTimeoutMin: 9,
    observationHours: 3,
    arrivalUrgentHours: 2,
    arrivalSoonHours: 24,
    businessStayMinNights: 3,
    handoverAcceptMin: 30,
    controlTestsRequired: 3,
    weakRssiDbm: -70,
  },
  options: {
    quietHoursEnabled: true,
    quietHoursStart: "02:00",
    quietHoursEnd: "06:00",
    requireGuestInformed: true,
    preferBackupWifi: true,
  },
  escalations: [
    {
      id: "wlan-handover",
      label: "Übergabe nicht angenommen",
      trigger: "Keine Übernahme durch lokales PM",
      afterMinutes: 30,
      timing: "after_event",
      fromTeam: "Property Management",
      toTeam: "PM-Leitung",
      active: true,
    },
    {
      id: "wlan-p2-sla",
      label: "P2-Frist überschritten",
      trigger: "Kein Fortschritt bei laufendem Aufenthalt / Anreise ≤ 2 Std.",
      afterMinutes: 120,
      timing: "after_event",
      fromTeam: "Property Management",
      toTeam: "PM-Leitung",
      active: true,
    },
    {
      id: "wlan-empty-escalate",
      label: "Leerstand auffällig → P4",
      trigger: "Beobachtung ohne Besserung bei leerer Wohnung",
      afterMinutes: 180,
      timing: "after_event",
      fromTeam: "Automatik",
      toTeam: "Property Management",
      active: true,
    },
  ],
};

export const DEFAULT_HEATING_CONFIG: WorkflowConfigData = {
  key: "heating",
  active: true,
  thresholds: {
    minTempStayC: 18,
    coldAlertTempC: 15,
    hotAlertTempC: 25,
    minTempDurationMin: 30,
    preCheckInWindowHours: 6,
    targetTempCheckInC: 20,
    humidityWarnPct: 60,
    humidityAlertPct: 70,
  },
  options: {
    guestReportImmediate: true,
    noBlanketRestarts: true,
    ownBoilerPartner: "Heizungsfachfirma",
    centralSystemPartner: "Hausverwaltung",
  },
  escalations: [
    {
      id: "heat-01-unclaimed",
      label: "01 · Auftrag nicht übernommen",
      trigger: "Reinigung reagiert nicht → PM; PM reagiert nicht → Bereitschaft",
      afterMinutes: 15,
      timing: "after_event",
      fromTeam: "Reinigungskraft",
      toTeam: "Property Management",
      active: true,
    },
    {
      id: "heat-02-no-finding",
      label: "02 · Kein Befund",
      trigger: "Erstprüfung ohne Ergebnis (bekannter Defekt sofort an PM)",
      afterMinutes: 30,
      timing: "after_event",
      fromTeam: "Erstprüfung / Gastservice",
      toTeam: "Property Management",
      active: true,
    },
    {
      id: "heat-03-no-appointment",
      label: "03 · Kein bestätigter Termin",
      trigger: "Fachpartner ohne Zusage → PM fasst nach oder sucht Ersatz",
      afterMinutes: 30,
      timing: "after_event",
      fromTeam: "Fachfirma / Hausverwaltung",
      toTeam: "Property Management",
      active: true,
    },
    {
      id: "heat-04-fix-insufficient",
      label: "04 · Fix reicht nicht",
      trigger: "Kein erwarteter Temperaturanstieg zum Prüfzeitpunkt",
      afterMinutes: 60,
      timing: "after_event",
      fromTeam: "Sensor + Rückmeldung",
      toTeam: "Property Management",
      active: true,
    },
    {
      id: "heat-05-checkin-risk",
      label: "05 · Anreise gefährdet",
      trigger: "Zieltemperatur vor Check-in voraussichtlich nicht erreichbar",
      afterMinutes: 60,
      timing: "before_checkin",
      fromTeam: "Property Management",
      toTeam: "PM + Guest Communication",
      active: true,
    },
  ],
};

export const getConfigs = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("workflowConfigs").collect();
    const byKey = new Map(rows.map((r) => [r.key, r]));
    const wlanRow = byKey.get("wlan");
    const heatingRow = byKey.get("heating");

    return {
      wlan: wlanRow
        ? {
            key: "wlan" as const,
            active: wlanRow.active,
            thresholds: { ...DEFAULT_WLAN_CONFIG.thresholds, ...wlanRow.thresholds },
            options: { ...DEFAULT_WLAN_CONFIG.options, ...(wlanRow.options ?? {}) },
            escalations: wlanRow.escalations,
            updatedAt: wlanRow.updatedAt,
          }
        : { ...DEFAULT_WLAN_CONFIG, updatedAt: null },
      heating: heatingRow
        ? {
            key: "heating" as const,
            active: heatingRow.active,
            thresholds: { ...DEFAULT_HEATING_CONFIG.thresholds, ...heatingRow.thresholds },
            options: { ...DEFAULT_HEATING_CONFIG.options, ...(heatingRow.options ?? {}) },
            escalations: heatingRow.escalations,
            updatedAt: heatingRow.updatedAt,
          }
        : { ...DEFAULT_HEATING_CONFIG, updatedAt: null },
    };
  },
});

export const saveConfig = mutation({
  args: {
    key: v.union(v.literal("wlan"), v.literal("heating")),
    active: v.boolean(),
    thresholds: v.record(v.string(), v.number()),
    options: v.optional(v.record(v.string(), v.union(v.string(), v.boolean(), v.number()))),
    escalations: v.array(escalationStep),
  },
  handler: async (ctx, { key, active, thresholds, options, escalations }) => {
    const existing = await ctx.db
      .query("workflowConfigs")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    const doc = { key, active, thresholds, options, escalations, updatedAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, doc);
      return existing._id;
    }
    return ctx.db.insert("workflowConfigs", doc);
  },
});

export const resetConfig = mutation({
  args: { key: v.union(v.literal("wlan"), v.literal("heating")) },
  handler: async (ctx, { key }) => {
    const existing = await ctx.db
      .query("workflowConfigs")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
  },
});

export const listRules = query({
  args: {},
  handler: async (ctx) => {
    return ctx.db.query("alertRules").order("desc").collect();
  },
});

export const createRule = mutation({
  args: {
    name: v.string(),
    metric: v.union(
      v.literal("offline_minutes"),
      v.literal("wifi_down_minutes"),
      v.literal("temperature_below"),
      v.literal("temperature_above"),
      v.literal("humidity_above"),
    ),
    threshold: v.number(),
    durationMinutes: v.number(),
    scope: v.string(),
    action: v.union(v.literal("reminder"), v.literal("create_ticket"), v.literal("escalate")),
    targetTeam: v.string(),
  },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Bitte einen Regelnamen eingeben.");
    return ctx.db.insert("alertRules", {
      ...args,
      name,
      active: true,
      createdAt: Date.now(),
    });
  },
});

export const toggleRule = mutation({
  args: { ruleId: v.id("alertRules"), active: v.boolean() },
  handler: async (ctx, { ruleId, active }) => {
    await ctx.db.patch(ruleId, { active });
  },
});

export const removeRule = mutation({
  args: { ruleId: v.id("alertRules") },
  handler: async (ctx, { ruleId }) => {
    await ctx.db.delete(ruleId);
  },
});
