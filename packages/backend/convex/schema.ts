import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/** Arbio-Prioritäten (HOW_WE_WORK): sofort, 2 Std., gleicher Arbeitstag, 24 Std. */
export const priority = v.union(v.literal("urgent"), v.literal("high"), v.literal("medium"), v.literal("low"));

export const ticketKind = v.union(
  v.literal("wifi_outage"),
  v.literal("heating_issue"),
  v.literal("sensor_offline"),
  v.literal("other"),
);

export const escalationStep = v.object({
  id: v.string(),
  label: v.string(),
  trigger: v.string(),
  afterMinutes: v.number(),
  timing: v.union(v.literal("after_event"), v.literal("before_checkin")),
  fromTeam: v.string(),
  toTeam: v.string(),
  active: v.boolean(),
});

export const ticketStatus = v.union(
  v.literal("detected"),
  v.literal("diagnosing"),
  v.literal("in_progress"),
  v.literal("verifying"),
  v.literal("closed"),
);

export const handoverStatus = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("declined"),
  v.literal("cancelled"),
);

export const ticketEventType = v.union(
  v.literal("created"),
  v.literal("signal"),
  v.literal("priority_changed"),
  v.literal("assigned"),
  v.literal("handover_requested"),
  v.literal("handover_accepted"),
  v.literal("handover_declined"),
  v.literal("handover_cancelled"),
  v.literal("escalated"),
  v.literal("work_order_created"),
  v.literal("work_order_finished"),
  v.literal("guest_informed"),
  v.literal("control_test"),
  v.literal("note"),
  v.literal("closed"),
);

/** Eine Work Order bearbeitet entweder ein eigener Mitarbeiter oder ein gebuchter Spezialist. */
export const workOrderAssignee = v.union(
  v.object({ kind: v.literal("employee"), employeeId: v.id("employees") }),
  v.object({ kind: v.literal("specialist"), specialistId: v.id("specialists") }),
);

export default defineSchema({
  /** Short lease serializes demo resets across terminals and releases after crashes. */
  seedLock: defineTable({
    token: v.string(),
    expiresAt: v.number(),
    jobId: v.optional(v.id("seedJobs")),
    progress: v.optional(v.string()),
  }),
  seedJobs: defineTable({
    requestId: v.string(),
    status: v.union(v.literal("queued"), v.literal("running"), v.literal("done"), v.literal("failed")),
    startedAt: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    error: v.optional(v.string()),
    result: v.optional(v.record(v.string(), v.number())),
  }).index("by_request", ["requestId"]),

  /** Interne Arbio-Teams. Cleaning-Partner und Technik sind extern und stehen in `specialists`. */
  teams: defineTable({
    key: v.string(),
    name: v.string(),
    description: v.string(),
    city: v.optional(v.string()),
    availability: v.optional(v.string()),
    externalId: v.optional(v.string()),
  }).index("by_key", ["key"]),

  /** Jeder Mitarbeiter gehört zu genau einem Team. */
  employees: defineTable({
    name: v.string(),
    teamId: v.id("teams"),
    /** Teamleitung, Empfänger von Eskalationen. Eine Leitung ist kein eigenes Team. */
    isLead: v.boolean(),
    role: v.string(),
    city: v.optional(v.string()),
    languages: v.array(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    availability: v.optional(v.string()),
    externalId: v.optional(v.string()),
  })
    .index("by_team", ["teamId"])
    .index("by_name", ["name"]),

  /** Buchbare Externe: Technikfirmen, Reinigungspartner und deren Reinigungskräfte. */
  specialists: defineTable({
    name: v.string(),
    kind: v.union(v.literal("technician"), v.literal("cleaning_partner"), v.literal("cleaner")),
    description: v.optional(v.string()),
    /** Reinigungskraft → ihr Reinigungspartner. */
    partnerId: v.optional(v.id("specialists")),
    company: v.optional(v.string()),
    city: v.optional(v.string()),
    languages: v.array(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    availability: v.optional(v.string()),
    externalId: v.optional(v.string()),
  })
    .index("by_kind", ["kind"])
    .index("by_name", ["name"]),

  /**
   * Regeln gehören zum Team, das eine Übergabe annehmen muss. Empfänger ist die
   * Leitung dieses Teams. Pro Ticket und Regel wird höchstens einmal eskaliert.
   */
  escalationRules: defineTable({
    teamId: v.id("teams"),
    trigger: v.union(v.literal("handover_not_accepted"), v.literal("respond_by_missed"), v.literal("fix_due_missed")),
    /** Minuten nach der jeweiligen Frist. */
    afterMinutes: v.number(),
    level: v.number(),
    label: v.string(),
    /** true = Vorschlag, nicht durch die Arbio-Unterlagen festgelegt. */
    isProposal: v.boolean(),
    active: v.boolean(),
  }).index("by_team", ["teamId", "level"]),

  /** Vermietete Wohnung (Apartment, Studio, Haus). */
  units: defineTable({
    externalId: v.string(),
    ref: v.string(),
    name: v.string(),
    unitType: v.string(),
    propertyName: v.string(),
    buildingRef: v.string(),
    address: v.string(),
    city: v.string(),
    country: v.string(),
    maxOccupancy: v.number(),
    internetProvider: v.optional(v.string()),
    heatingType: v.optional(v.union(v.literal("own_boiler"), v.literal("central"))),
    wifi: v.optional(
      v.object({
        ssid: v.string(),
        password: v.string(),
        routerLocation: v.optional(v.string()),
        instructions: v.optional(v.string()),
      }),
    ),
    /** In der Web-App angelegt statt aus dem Datenpaket; `bun run seed` lässt sie stehen. */
    createdInApp: v.optional(v.boolean()),
  })
    .index("by_external_id", ["externalId"])
    .index("by_ref", ["ref"]),

  reservations: defineTable({
    externalId: v.string(),
    unitId: v.id("units"),
    channel: v.string(),
    lifecycleState: v.string(),
    paymentState: v.string(),
    arrivalDate: v.string(),
    departureDate: v.string(),
    checkInAt: v.number(),
    checkOutAt: v.number(),
    guestName: v.string(),
    guestEmail: v.optional(v.string()),
    guestPhone: v.optional(v.string()),
    guestLanguage: v.optional(v.string()),
    numberOfGuests: v.number(),
    purposeOfTravel: v.optional(v.string()),
    guestNotes: v.optional(v.string()),
  })
    .index("by_external_id", ["externalId"])
    .index("by_unit_check_in", ["unitId", "checkInAt"]),

  /** ESP-Sensor: misst alle 3 Minuten Internet und Temperatur. */
  devices: defineTable({
    hardwareId: v.string(),
    name: v.string(),
    /** Aktuell eingebaut in; leer = nicht verbaut. */
    unitId: v.optional(v.id("units")),
    /** Ab hier zeigt der Verlauf Daten, davor ist nichts zu erwarten. */
    startedAt: v.number(),
    lastSeenAt: v.optional(v.number()),
  })
    .index("by_hardware_id", ["hardwareId"])
    .index("by_unit", ["unitId"]),

  /** Messzeit und Empfangszeit getrennt, damit verspätete Messungen den Verlauf ergänzen können. */
  measurements: defineTable({
    deviceId: v.id("devices"),
    /** Wohnung zum Messzeitpunkt; bleibt korrekt, wenn das Gerät später getauscht wird. */
    unitId: v.id("units"),
    measuredAt: v.number(),
    receivedAt: v.number(),
    internetOk: v.boolean(),
    temperatureC: v.optional(v.number()),
  })
    .index("by_unit_measured", ["unitId", "measuredAt"])
    .index("by_device_measured", ["deviceId", "measuredAt"]),

  /**
   * Echte, in der UI registrierte Geräte. Getrennt von `devices`, damit `bun run seed`
   * sie nie löscht. Wer die Empfangs-URL kennt, darf senden; es gibt kein weiteres Secret.
   */
  sensors: defineTable({
    temperatureOffsetC: v.optional(v.number()),
    hardwareId: v.optional(v.string()),
    fingerprint: v.optional(v.string()),
    discoveredAt: v.optional(v.number()),
    lanTemperatureC: v.optional(v.number()),
    lanHumidityPct: v.optional(v.number()),
    lanRssi: v.optional(v.number()),
    name: v.string(),
    /** Zufälliger Teil der Empfangs-URL `/sensors/<ingestKey>`. */
    ingestKey: v.string(),
    /**
     * Wohnung, in der das Gerät hängt. Über die feste `externalId` statt der Convex-ID,
     * weil `bun run seed` die Wohnungen aus dem Datenpaket mit neuen IDs anlegt.
     */
    unitExternalId: v.optional(v.string()),
    lastSeenAt: v.optional(v.number()),
  })
    .index("by_ingest_key", ["ingestKey"])
    .index("by_hardware_id", ["hardwareId"])
    .index("by_unit", ["unitExternalId"]),

  sensorReadings: defineTable({
    sensorId: v.id("sensors"),
    /** Wohnung zum Empfangszeitpunkt; bleibt korrekt, wenn das Gerät später umzieht. */
    unitExternalId: v.optional(v.string()),
    measuredAt: v.number(),
    receivedAt: v.number(),
    internetOk: v.optional(v.boolean()),
    temperatureC: v.optional(v.number()),
    /** Alle weiteren Felder aus dem JSON, unverändert übernommen. */
    extra: v.optional(v.record(v.string(), v.union(v.number(), v.boolean(), v.string()))),
  })
    .index("by_sensor_measured", ["sensorId", "measuredAt"])
    .index("by_unit_measured", ["unitExternalId", "measuredAt"]),

  /** Direkte Antworten im WLAN. Den Zeitpunkt der DHT-Messung kennt nur der ESP. */
  sensorLanReadings: defineTable({
    sensorId: v.id("sensors"),
    observedAt: v.number(),
    temperatureC: v.optional(v.number()),
    humidityPct: v.optional(v.number()),
    rssi: v.number(),
  }).index("by_sensor_observed", ["sensorId", "observedAt"]),

  /**
   * Fallverantwortung liegt bei `ownerTeamId` und wechselt nur durch eine
   * angenommene Übergabe. Gastkontakt läuft parallel über `guestContactTeamId`.
   */
  tickets: defineTable({
    number: v.number(),
    unitId: v.id("units"),
    reservationId: v.optional(v.id("reservations")),
    kind: ticketKind,
    title: v.string(),
    reason: v.string(),
    status: ticketStatus,
    priority,
    /** Bestätigte Priorität wird bei Funkstille nicht herabgestuft. */
    priorityConfirmed: v.boolean(),
    ownerTeamId: v.id("teams"),
    assigneeId: v.optional(v.id("employees")),
    guestContactTeamId: v.id("teams"),
    nextAction: v.optional(v.string()),
    /** Bis wann sich das verantwortliche Team gekümmert haben muss (aus der Priorität). */
    respondBy: v.number(),
    /** Bis wann das Problem behoben sein soll. Wird durch neue Messungen nicht zurückgesetzt. */
    fixDueAt: v.optional(v.number()),
    guestInformedAt: v.optional(v.number()),
    /** Aufeinanderfolgende gute Kontrolltests; ein Fehler setzt auf 0. */
    controlTestsPassed: v.number(),
    openedAt: v.number(),
    closedAt: v.optional(v.number()),
  })
    .index("by_number", ["number"])
    .index("by_unit_kind", ["unitId", "kind", "openedAt"])
    .index("by_owner_status", ["ownerTeamId", "status"])
    .index("by_status", ["status", "openedAt"]),

  /** Messungen, die ein Ticket ausgelöst oder aktualisiert haben (m:n). */
  ticketSignals: defineTable({
    ticketId: v.id("tickets"),
    measurementId: v.id("measurements"),
  })
    .index("by_ticket", ["ticketId"])
    .index("by_measurement", ["measurementId"]),

  /** Höchstens eine offene Übergabe pro Ticket (in den Mutations geprüft). */
  handovers: defineTable({
    ticketId: v.id("tickets"),
    fromTeamId: v.id("teams"),
    toTeamId: v.id("teams"),
    status: handoverStatus,
    requestedById: v.optional(v.id("employees")),
    requestedAt: v.number(),
    acceptBy: v.number(),
    respondedById: v.optional(v.id("employees")),
    respondedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    scheduledCheckId: v.optional(v.id("_scheduled_functions")),
  })
    .index("by_ticket", ["ticketId", "requestedAt"])
    .index("by_ticket_status", ["ticketId", "status"])
    .index("by_to_team_status", ["toTeamId", "status"]),

  /** Benachrichtigung, kein Wechsel der Verantwortung. */
  escalations: defineTable({
    ticketId: v.id("tickets"),
    ruleId: v.id("escalationRules"),
    handoverId: v.optional(v.id("handovers")),
    notifiedTeamId: v.id("teams"),
    notifiedEmployeeId: v.optional(v.id("employees")),
    firedAt: v.number(),
    acknowledgedAt: v.optional(v.number()),
    acknowledgedById: v.optional(v.id("employees")),
  })
    .index("by_ticket_rule", ["ticketId", "ruleId"])
    .index("by_employee", ["notifiedEmployeeId", "firedAt"]),

  /** Arbeitsauftrag (Reinigung oder Reparatur). Wechselt nie die Fallverantwortung. */
  workOrders: defineTable({
    ticketId: v.optional(v.id("tickets")),
    unitId: v.id("units"),
    reservationId: v.optional(v.id("reservations")),
    createdById: v.id("employees"),
    assignee: v.optional(workOrderAssignee),
    department: v.union(v.literal("housekeeping"), v.literal("maintenance")),
    title: v.string(),
    status: v.union(v.literal("not_started"), v.literal("in_progress"), v.literal("finished"), v.literal("cancelled")),
    scheduledFor: v.optional(v.number()),
    finishedAt: v.optional(v.number()),
    notes: v.optional(v.string()),
    externalId: v.optional(v.string()),
  })
    .index("by_ticket", ["ticketId"])
    .index("by_unit_scheduled", ["unitId", "scheduledFor"])
    .index("by_assignee_employee", ["assignee.employeeId"])
    .index("by_assignee_specialist", ["assignee.specialistId"]),

  /** Append-only Verlauf pro Ticket. */
  ticketEvents: defineTable({
    ticketId: v.id("tickets"),
    at: v.number(),
    type: ticketEventType,
    text: v.string(),
    actorId: v.optional(v.id("employees")),
    teamId: v.optional(v.id("teams")),
  }).index("by_ticket", ["ticketId", "at"]),

  /** Live-Recherchen des WLAN-Provider-Agenten (Tavily) pro Apartment. */
  providerChecks: defineTable({
    unitExternalId: v.string(),
    apartmentName: v.string(),
    city: v.string(),
    address: v.optional(v.string()),
    provider: v.string(),
    question: v.optional(v.string()),
    status: v.union(v.literal("running"), v.literal("done"), v.literal("error")),
    verdict: v.optional(
      v.union(v.literal("outage"), v.literal("degraded"), v.literal("ok"), v.literal("unknown")),
    ),
    steps: v.array(
      v.object({
        at: v.number(),
        label: v.string(),
        detail: v.optional(v.string()),
      }),
    ),
    summary: v.optional(v.string()),
    summaryEn: v.optional(v.string()),
    draftMessageDe: v.optional(v.string()),
    draftMessageEn: v.optional(v.string()),
    generatedBy: v.optional(v.union(v.literal("gemini"), v.literal("fallback"))),
    sources: v.array(
      v.object({
        title: v.string(),
        url: v.string(),
        snippet: v.string(),
        publishedDate: v.optional(v.string()),
      }),
    ),
    error: v.optional(v.string()),
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
  }).index("by_unit_started", ["unitExternalId", "startedAt"]),

  /** Konfigurierbare Playbooks für WLAN-Störung und Heizung (von `bun run seed` unberührt). */
  workflowConfigs: defineTable({
    key: v.union(v.literal("wlan"), v.literal("heating")),
    active: v.boolean(),
    thresholds: v.record(v.string(), v.number()),
    options: v.optional(v.record(v.string(), v.union(v.string(), v.boolean(), v.number()))),
    escalations: v.array(escalationStep),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /** Frei konfigurierbare Wenn-Dann-Regeln für Reminder & Eskalationen (von `bun run seed` unberührt). */
  alertRules: defineTable({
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
    active: v.boolean(),
    createdAt: v.number(),
  }),
});
