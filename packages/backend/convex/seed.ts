/**
 * Befüllt die Datenbank aus dem Arbio-Datenpaket (data/arbio-bbh-2026).
 *
 * Vom Repository-Root aus:
 *   bun run seed         Demo-Daten vollständig neu aufbauen
 *   bun run seed:clear   vom Seed verwaltete Tabellen leeren
 *
 * Messungen und das Demo-Ticket (S09) sind erfunden und relativ zum Seed-Zeitpunkt.
 */
import { v } from "convex/values";
import type { Id, TableNames } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import type { ActionCtx, MutationCtx } from "./_generated/server";
import { DEMO_DEVICES, generateMeasurements } from "./lib/demoMeasurements";
import { defaultProviderForUnit } from "./lib/providerStatusHelpers";
import { retrySeedConflict } from "./lib/seedRetry";
import { HOUR, MINUTE, berlinTime, nextWorkingDayAt } from "./lib/time";
import jobsJson from "../../../data/arbio-bbh-2026/data/cleaning_and_repairs.json";
import peopleJson from "../../../data/arbio-bbh-2026/data/people.json";
import propertiesJson from "../../../data/arbio-bbh-2026/data/properties.json";
import reservationsJson from "../../../data/arbio-bbh-2026/data/reservations.json";
import unitsJson from "../../../data/arbio-bbh-2026/data/units.json";

interface RawPerson {
  _id: string;
  type: "Team" | "Employee" | "Technician" | "Cleaner" | "Owner" | "Tool" | "System";
  name: string;
  description: string;
  parent: string | null;
  attributes: { city?: string; availability?: string; languages?: string[]; company?: string };
  contacts: { type: string; value: string }[];
}

interface RawLayer {
  resourceId: string;
  layer: "city" | "property" | "building";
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

interface RawReservation {
  resourceId: string;
  unitResourceId: string;
  channelName: string;
  lifecycleState: string;
  paymentState: string;
  arrivalDate: string;
  departureDate: string;
  checkInTime: string;
  checkOutTime: string;
  guest: {
    fullName: string;
    email: string | null;
    phone: string | null;
    preferredLanguage: string | null;
    composition: { numberOfGuests: number };
    trip: { purposeOfTravel: string | null };
  };
  operationalData: { guestNotes: string | null };
}

interface RawJob {
  jobId: number;
  unitResourceId: string;
  reservationResourceId: string | null;
  name: string;
  department: "housekeeping" | "maintenance";
  status: "not_started" | "finished";
  scheduledDate: string | null;
  scheduledTime: string | null;
  finishedAt: string | null;
  assignees: string[];
  notes: string | null;
}

const people = peopleJson as RawPerson[];
const layers = propertiesJson as RawLayer[];
const units = unitsJson as RawUnit[];
const reservations = reservationsJson as RawReservation[];
const jobs = jobsJson as RawJob[];

/** Interne Teams. Cleaning-Partner sind im Datenpaket auch „Team“, gehören aber zu den Spezialisten. */
const TEAM_NAMES: Record<string, string> = {
  guest_comm_de_at: "Guest Communication",
  property_management_de: "Property Management Berlin",
  property_management_at: "Property Management Wien",
  guest_experience: "Guest Experience",
  central_ops: "Central Ops",
  finops: "FinOps",
};

/** Teams, deren Mitarbeiter Arbeitsaufträge für eine Stadt anlegen. */
const PM_TEAM_BY_CITY: Record<string, string> = {
  Berlin: "property_management_de",
  Wien: "property_management_at",
};

const TABLES: TableNames[] = [
  "ticketEvents",
  "ticketSignals",
  "escalations",
  "handovers",
  "workOrders",
  "tickets",
  "measurements",
  "devices",
  "reservations",
  "escalationRules",
  "employees",
  "specialists",
  "units",
  "teams",
];

type SeededDevice = { deviceId: Id<"devices">; unitId: Id<"units">; hardwareId: string };

const BATCH_SIZE = 1000;
const LOCK_LEASE = MINUTE;

async function touchLock(ctx: MutationCtx, token: string, progress?: string) {
  const lock = await ctx.db.query("seedLock").first();
  if (!lock || lock.token !== token || lock.expiresAt <= Date.now()) {
    throw new Error("Seed-Sperre abgelaufen. Bitte `bun run seed` erneut starten.");
  }
  await ctx.db.patch(lock._id, { expiresAt: Date.now() + LOCK_LEASE, ...(progress ? { progress } : {}) });
}

async function withSeedLock<T>(ctx: ActionCtx, operation: (token: string) => Promise<T>, jobId?: Id<"seedJobs">): Promise<T> {
  const token = crypto.randomUUID();
  const deadline = Date.now() + 5 * MINUTE;
  let waiting = false;
  while (!(await retrySeedConflict(() => ctx.runMutation(internal.seed.acquireLock, { token, jobId })))) {
    if (!waiting) console.info("[Seed] Ein anderer Reset läuft. Warte auf Abschluss …");
    waiting = true;
    if (Date.now() >= deadline) throw new Error("Ein anderer Seed läuft noch. Bitte nach dessen Abschluss erneut starten.");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  try {
    return await operation(token);
  } finally {
    await retrySeedConflict(() => ctx.runMutation(internal.seed.releaseLock, { token }));
  }
}

async function clearTables(ctx: ActionCtx, token: string): Promise<Record<string, number>> {
  const deleted: Record<string, number> = {};
  console.info("[Seed] Entferne vorhandene Demo-Daten …");
  for (const table of TABLES) {
    deleted[table] = 0;
    let cursor: string | null = null;
    for (;;) {
      const page: { deleted: number; cursor: string; done: boolean } = await retrySeedConflict(() =>
        ctx.runMutation(internal.seed.clearPage, { table, token, cursor, deletedSoFar: deleted[table] }),
      );
      deleted[table] += page.deleted;
      cursor = page.cursor;
      if (page.done) break;
      if (deleted[table] % 2000 === 0) console.info(`[Seed] ${table}: ${deleted[table]} gelöscht …`);
    }
    console.info(`[Seed] ${table}: ${deleted[table]} gelöscht.`);
  }
  return deleted;
}

export const acquireLock = internalMutation({
  args: { token: v.string(), jobId: v.optional(v.id("seedJobs")) },
  handler: async (ctx, { token, jobId }): Promise<boolean> => {
    const lock = await ctx.db.query("seedLock").first();
    if (lock && lock.expiresAt > Date.now()) return false;
    if (lock) await ctx.db.delete(lock._id);
    await ctx.db.insert("seedLock", { token, jobId, expiresAt: Date.now() + LOCK_LEASE, progress: "Entferne vorhandene Demo-Daten …" });
    if (jobId) await ctx.db.patch(jobId, { status: "running", startedAt: Date.now() });
    return true;
  },
});

export const releaseLock = internalMutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const lock = await ctx.db.query("seedLock").first();
    if (lock?.token === token) await ctx.db.delete(lock._id);
  },
});

const contact = (p: RawPerson, type: string) => p.contacts.find((c) => c.type === type)?.value;
const orUndefined = <T>(value: T | null | undefined) => value ?? undefined;

async function seedDatabase(ctx: ActionCtx, jobId?: Id<"seedJobs">): Promise<{ devices: number; measurements: number }> {
  return withSeedLock(ctx, async (token) => {
      await clearTables(ctx, token);
      const now = Date.now();
      console.info("[Seed] Importiere Wohnungen, Teams, Gäste und Aufträge …");
      const devices: SeededDevice[] = await retrySeedConflict(() => ctx.runMutation(internal.seed.importBase, { now, token }));

      let measurements = 0;
      for (const device of devices) {
        const demo = DEMO_DEVICES.find((d) => d.hardwareId === device.hardwareId)!;
        const rows = generateMeasurements(demo, now);
        for (let i = 0; i < rows.length; i += BATCH_SIZE) {
          await retrySeedConflict(() => ctx.runMutation(internal.seed.insertMeasurements, {
            token,
            progress: `Importiere ${device.hardwareId}: ${Math.min(i + BATCH_SIZE, rows.length)}/${rows.length} Messwerte`,
            deviceId: device.deviceId,
            unitId: device.unitId,
            rows: rows.slice(i, i + BATCH_SIZE),
          }));
        }
        measurements += rows.length;
        console.info(`[Seed] ${device.hardwareId}: ${rows.length} Messwerte importiert (${measurements} insgesamt).`);
      }

      await retrySeedConflict(() => ctx.runMutation(internal.seed.insertDemoTicket, { now, token }));
      console.info(`[Seed] Fertig: ${devices.length} Geräte, ${measurements} Messwerte und Demo-Ticket angelegt.`);
      return { devices: devices.length, measurements };
    }, jobId);
}

export const run = internalAction({
  args: {},
  handler: async (ctx): Promise<{ devices: number; measurements: number }> => seedDatabase(ctx),
});

/** Start quickly, then poll status; a full reset can exceed the CLI's HTTP timeout. */
export const start = internalMutation({
  args: { requestId: v.string(), clearOnly: v.boolean() },
  handler: async (ctx, { requestId, clearOnly }) => {
    const existing = await ctx.db.query("seedJobs").withIndex("by_request", (q) => q.eq("requestId", requestId)).unique();
    if (existing) return existing._id;
    const jobId = await ctx.db.insert("seedJobs", { requestId, status: "queued" });
    await ctx.scheduler.runAfter(0, internal.seed.runJob, { jobId, clearOnly });
    return jobId;
  },
});

export const status = internalQuery({
  args: { jobId: v.id("seedJobs") },
  handler: async (ctx, { jobId }) => {
    const job = await ctx.db.get(jobId);
    if (!job) throw new Error("Seed-Auftrag nicht gefunden.");
    const lock = await ctx.db.query("seedLock").first();
    if (job.status === "running" && (lock?.jobId !== jobId || lock.expiresAt <= Date.now())) {
      // The action may have just released the lease and be saving its result.
      if ((lock?.jobId === jobId && lock.expiresAt <= Date.now()) || !job.startedAt || Date.now() - job.startedAt > 10 * MINUTE) {
        return { ...job, status: "failed" as const, error: "Seed-Prozess unterbrochen. Bitte bun run seed erneut starten." };
      }
    }
    return {
      ...job,
      progress: lock?.jobId === jobId
        ? lock.progress
        : lock ? "Ein anderer Reset läuft; warte auf Abschluss …" : "Warte auf den Seed-Prozess …",
    };
  },
});

export const finishJob = internalMutation({
  args: { jobId: v.id("seedJobs"), result: v.optional(v.record(v.string(), v.number())), error: v.optional(v.string()) },
  handler: async (ctx, { jobId, result, error }) => {
    await ctx.db.patch(jobId, { status: error ? "failed" : "done", result, error, finishedAt: Date.now() });
  },
});

export const runJob = internalAction({
  args: { jobId: v.id("seedJobs"), clearOnly: v.boolean() },
  handler: async (ctx, { jobId, clearOnly }) => {
    try {
      const result = clearOnly
        ? await withSeedLock(ctx, (token) => clearTables(ctx, token), jobId)
        : await seedDatabase(ctx, jobId);
      await ctx.runMutation(internal.seed.finishJob, { jobId, result });
    } catch (error) {
      await ctx.runMutation(internal.seed.finishJob, { jobId, error: error instanceof Error ? error.message : String(error) });
    }
  },
});

export const importBase = internalMutation({
  args: { now: v.number(), token: v.string() },
  handler: async (ctx, { now, token }): Promise<SeededDevice[]> => {
    await touchLock(ctx, token, "Importiere Wohnungen, Teams, Gäste und Aufträge …");

    const teamIds = new Map<string, Id<"teams">>();
    const teamIdByExternal = new Map<string, Id<"teams">>();
    for (const p of people) {
      if (p.type !== "Team" || !TEAM_NAMES[p.name]) continue;
      const id = await ctx.db.insert("teams", {
        key: p.name,
        name: TEAM_NAMES[p.name],
        description: p.description,
        city: p.attributes.city,
        availability: p.attributes.availability,
        externalId: p._id,
      });
      teamIds.set(p.name, id);
      teamIdByExternal.set(p._id, id);
    }

    const employeeIds = new Map<string, Id<"employees">>();
    for (const p of people) {
      if (p.type !== "Employee") continue;
      const teamId = teamIdByExternal.get(p.parent ?? "");
      if (!teamId) throw new Error(`Kein Team für ${p.name}`);
      employeeIds.set(
        p.name,
        await ctx.db.insert("employees", {
          name: p.name,
          teamId,
          isLead: p.description.startsWith("Property Manager"),
          role: p.description,
          city: p.attributes.city,
          languages: p.attributes.languages ?? [],
          email: contact(p, "email"),
          phone: contact(p, "phone"),
          availability: p.attributes.availability,
          externalId: p._id,
        }),
      );
    }

    const specialistIds = new Map<string, Id<"specialists">>();
    const partnerIds = new Map<string, Id<"specialists">>();
    const insertSpecialist = async (p: RawPerson, kind: "technician" | "cleaning_partner" | "cleaner") => {
      const id = await ctx.db.insert("specialists", {
        name: p.name,
        kind,
        description: p.description,
        partnerId: kind === "cleaner" ? partnerIds.get(p.parent ?? "") : undefined,
        company: p.attributes.company,
        city: p.attributes.city,
        languages: p.attributes.languages ?? [],
        email: contact(p, "email"),
        phone: contact(p, "phone"),
        availability: p.attributes.availability,
        externalId: p._id,
      });
      specialistIds.set(p.name, id);
      return id;
    };
    for (const p of people) {
      if (p.type === "Team" && !TEAM_NAMES[p.name]) partnerIds.set(p._id, await insertSpecialist(p, "cleaning_partner"));
    }
    for (const p of people) {
      if (p.type === "Technician") await insertSpecialist(p, "technician");
      if (p.type === "Cleaner") await insertSpecialist(p, "cleaner");
    }

    for (const key of Object.values(PM_TEAM_BY_CITY)) {
      const teamId = teamIds.get(key)!;
      await ctx.db.insert("escalationRules", {
        teamId,
        trigger: "handover_not_accepted",
        afterMinutes: 0,
        level: 1,
        label: "Übergabe nicht rechtzeitig angenommen → Teamleitung",
        isProposal: true,
        active: true,
      });
      await ctx.db.insert("escalationRules", {
        teamId,
        trigger: "fix_due_missed",
        afterMinutes: 0,
        level: 2,
        label: "Reparaturfrist überschritten → Teamleitung",
        isProposal: true,
        active: true,
      });
    }

    const layerByPmsId = new Map(layers.map((l) => [l.pmsId, l]));
    const unitIds = new Map<string, Id<"units">>();
    const unitCity = new Map<string, string>();
    for (const u of units) {
      const building = layerByPmsId.get(u.parent)!;
      const property = layerByPmsId.get(building.parent!)!;
      const city = layerByPmsId.get(property.parent!)!;
      const wifi = u.profile.wifiDetails;
      unitIds.set(
        u.resourceId,
        await ctx.db.insert("units", {
          externalId: u.resourceId,
          ref: u.idReference,
          name: u.profile.name,
          unitType: u.profile.unitType,
          propertyName: property.profile?.name ?? property.idReference,
          buildingRef: building.idReference,
          address: property.profile?.address?.fullAddress ?? "",
          city: city.city!,
          country: city.country!,
          maxOccupancy: u.maxOccupancy,
          internetProvider: defaultProviderForUnit(city.city!, `${u.resourceId}-${u.profile.name}`),
          wifi: wifi
            ? {
                ssid: wifi.ssid,
                password: wifi.password,
                routerLocation: orUndefined(wifi.routerLocation),
                instructions: orUndefined(wifi.instructions),
              }
            : undefined,
        }),
      );
      unitCity.set(u.resourceId, city.city!);
    }

    const reservationIds = new Map<string, Id<"reservations">>();
    for (const r of reservations) {
      reservationIds.set(
        r.resourceId,
        await ctx.db.insert("reservations", {
          externalId: r.resourceId,
          unitId: unitIds.get(r.unitResourceId)!,
          channel: r.channelName,
          lifecycleState: r.lifecycleState,
          paymentState: r.paymentState,
          arrivalDate: r.arrivalDate,
          departureDate: r.departureDate,
          checkInAt: berlinTime(r.arrivalDate, r.checkInTime),
          checkOutAt: berlinTime(r.departureDate, r.checkOutTime),
          guestName: r.guest.fullName,
          guestEmail: orUndefined(r.guest.email),
          guestPhone: orUndefined(r.guest.phone),
          guestLanguage: orUndefined(r.guest.preferredLanguage),
          numberOfGuests: r.guest.composition.numberOfGuests,
          purposeOfTravel: orUndefined(r.guest.trip.purposeOfTravel),
          guestNotes: orUndefined(r.operationalData.guestNotes),
        }),
      );
    }

    // Das Datenpaket sagt nicht, wer einen Auftrag angelegt hat: wir nehmen die PM-Leitung der Stadt.
    const leadByCity = new Map<string, Id<"employees">>();
    for (const [city, key] of Object.entries(PM_TEAM_BY_CITY)) {
      const teamId = teamIds.get(key)!;
      const lead = (await ctx.db.query("employees").withIndex("by_team", (q) => q.eq("teamId", teamId)).collect()).find(
        (e) => e.isLead,
      );
      leadByCity.set(city, lead!._id);
    }

    for (const job of jobs) {
      const [name] = job.assignees;
      let assignee: { kind: "employee"; employeeId: Id<"employees"> } | { kind: "specialist"; specialistId: Id<"specialists"> } | undefined;
      if (name && employeeIds.has(name)) assignee = { kind: "employee", employeeId: employeeIds.get(name)! };
      else if (name) {
        // Nur im Reparaturplan genannt (z. B. „Malermeister Kunz“): als Technik anlegen.
        let specialistId = specialistIds.get(name);
        if (!specialistId) {
          specialistId = await ctx.db.insert("specialists", {
            name,
            kind: "technician",
            description: "Nur im Reinigungs- und Reparaturplan genannt",
            city: unitCity.get(job.unitResourceId),
            languages: [],
          });
          specialistIds.set(name, specialistId);
        }
        assignee = { kind: "specialist", specialistId };
      }

      await ctx.db.insert("workOrders", {
        unitId: unitIds.get(job.unitResourceId)!,
        reservationId: job.reservationResourceId ? reservationIds.get(job.reservationResourceId) : undefined,
        createdById: leadByCity.get(unitCity.get(job.unitResourceId)!)!,
        assignee,
        department: job.department,
        title: job.name,
        status: job.status,
        scheduledFor: job.scheduledDate ? berlinTime(job.scheduledDate, job.scheduledTime ?? "00:00") : undefined,
        finishedAt: job.finishedAt ? Date.parse(job.finishedAt) : undefined,
        notes: orUndefined(job.notes),
        externalId: String(job.jobId),
      });
    }

    const devices: SeededDevice[] = [];
    for (const d of DEMO_DEVICES) {
      const unitId = unitIds.get(d.unitExternalId)!;
      const deviceId = await ctx.db.insert("devices", {
        hardwareId: d.hardwareId,
        name: `ESP ${d.hardwareId.replace("esp-", "").toUpperCase()}`,
        unitId,
        startedAt: now - d.startedAgo,
      });
      devices.push({ deviceId, unitId, hardwareId: d.hardwareId });
    }
    return devices;
  },
});

export const insertMeasurements = internalMutation({
  args: {
    token: v.string(),
    progress: v.optional(v.string()),
    deviceId: v.id("devices"),
    unitId: v.id("units"),
    rows: v.array(
      v.object({ measuredAt: v.number(), receivedAt: v.number(), internetOk: v.boolean(), temperatureC: v.number() }),
    ),
  },
  handler: async (ctx, { token, progress, deviceId, unitId, rows }) => {
    await touchLock(ctx, token, progress);
    for (const row of rows) await ctx.db.insert("measurements", { deviceId, unitId, ...row });
    const last = rows[rows.length - 1];
    const device = await ctx.db.get(deviceId);
    if (last && (!device?.lastSeenAt || device.lastSeenAt < last.receivedAt)) {
      await ctx.db.patch(deviceId, { lastSeenAt: last.receivedAt });
    }
  },
});

/** S09: WLAN-Ausfall in Kanalblick 1.2, Gast arbeitet von dort. Übergabe an PM Berlin offen. */
export const insertDemoTicket = internalMutation({
  args: { now: v.number(), token: v.string() },
  handler: async (ctx, { now, token }) => {
    await touchLock(ctx, token, "Lege Demo-Ticket an …");
    const unit = (await ctx.db
      .query("units")
      .withIndex("by_external_id", (q) => q.eq("externalId", "unt-467bd4d4d64f"))
      .unique())!;
    const reservation = await ctx.db
      .query("reservations")
      .withIndex("by_external_id", (q) => q.eq("externalId", "rsv-c3c3c18f9dec"))
      .unique();
    const team = async (key: string) =>
      (await ctx.db.query("teams").withIndex("by_key", (q) => q.eq("key", key)).unique())!._id;
    const guestComm = await team("guest_comm_de_at");
    const pmBerlin = await team("property_management_de");
    const lena = (await ctx.db.query("employees").withIndex("by_name", (q) => q.eq("name", "Lena Hartmann")).unique())!;

    const failed = (
      await ctx.db
        .query("measurements")
        .withIndex("by_unit_measured", (q) => q.eq("unitId", unit._id).gte("measuredAt", now - 2 * HOUR))
        .collect()
    )
      .filter((m) => !m.internetOk)
      .slice(0, 3);
    if (failed.length < 3) throw new Error("Keine Fehlmessungen für S09 gefunden");

    const openedAt = failed[2].receivedAt + MINUTE;
    const respondBy = openedAt + 2 * HOUR;
    const requestedAt = openedAt + 15 * MINUTE;

    const ticketId = await ctx.db.insert("tickets", {
      number: 1,
      unitId: unit._id,
      reservationId: reservation?._id,
      kind: "wifi_outage",
      title: "WLAN ausgefallen",
      reason: "Drei fehlgeschlagene Internettests in Folge; Gast arbeitet von der Wohnung aus (12 Nächte)",
      status: "diagnosing",
      priority: "high",
      priorityConfirmed: true,
      ownerTeamId: guestComm,
      guestContactTeamId: guestComm,
      nextAction: "PM Berlin nimmt die Übergabe an und klärt die Störung mit dem Provider",
      respondBy,
      fixDueAt: nextWorkingDayAt(openedAt, 12),
      controlTestsPassed: 0,
      openedAt,
    });
    for (const m of failed) await ctx.db.insert("ticketSignals", { ticketId, measurementId: m._id });

    await ctx.db.insert("handovers", {
      ticketId,
      fromTeamId: guestComm,
      toTeamId: pmBerlin,
      status: "pending",
      requestedById: lena._id,
      requestedAt,
      acceptBy: respondBy,
      note: "Router-Neustart durch Gast ohne Erfolg, Internet-LED bleibt aus",
    });

    const events = [
      { at: openedAt, type: "created" as const, text: "Drei fehlgeschlagene Internettests → Vorfall erzeugt", teamId: guestComm },
      {
        at: openedAt + 3 * MINUTE,
        type: "priority_changed" as const,
        text: "Priorität high bestätigt: Geschäftsreise, Remote Worker, 12 Nächte",
        teamId: guestComm,
        actorId: lena._id,
      },
      {
        at: openedAt + 10 * MINUTE,
        type: "note" as const,
        text: "WLAN-Daten erneut gesendet; Gast hat die FRITZ!Box neu gestartet, Internet-LED bleibt aus",
        teamId: guestComm,
        actorId: lena._id,
      },
      {
        at: requestedAt,
        type: "handover_requested" as const,
        text: "Übergabe an Property Management Berlin angefragt. Guest Communication bleibt bis zur Annahme zuständig",
        teamId: guestComm,
        actorId: lena._id,
      },
    ].filter((e) => e.at <= now);
    for (const e of events) await ctx.db.insert("ticketEvents", { ticketId, ...e });
  },
});

export const clear = internalAction({
  args: {},
  handler: async (ctx): Promise<Record<string, number>> => {
    return withSeedLock(ctx, (token) => clearTables(ctx, token));
  },
});

export const clearPage = internalMutation({
  args: { table: v.string(), token: v.string(), cursor: v.union(v.string(), v.null()), deletedSoFar: v.number() },
  handler: async (ctx, { table, token, cursor, deletedSoFar }) => {
    if (!TABLES.includes(table as TableNames)) throw new Error(`Keine Seed-Tabelle: ${table}`);
    const page = await ctx.db.query(table as TableNames).paginate({ numItems: BATCH_SIZE, cursor });
    // In der App angelegte Wohnungen gehören nicht zur Demo und bleiben stehen.
    const doomed = page.page.filter((doc) => !(table === "units" && "createdInApp" in doc && doc.createdInApp));
    await touchLock(ctx, token, `Lösche ${table}: ${deletedSoFar + doomed.length} Einträge entfernt`);
    await Promise.all(doomed.map((doc) => ctx.db.delete(doc._id)));
    return { deleted: doomed.length, cursor: page.continueCursor, done: page.isDone };
  },
});
