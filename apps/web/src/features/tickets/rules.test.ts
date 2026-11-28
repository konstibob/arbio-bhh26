/// <reference types="bun" />
/**
 * Akzeptanzfälle aus dem Konzept (sensarbio-ui-logik.md, "Vor Implementierung als Akzeptanzfälle festhalten").
 */
import { describe, expect, test } from "bun:test";

import { MINUTE } from "@/domain/format";
import {
  acceptHandover,
  applyClock,
  assign,
  changeTeam,
  closeBlockers,
  closeTicket,
  markGuestInformed,
  nextWorkflow,
  reassessPriority,
  recordControlTest,
  requestHandover,
  upsertWlanIncident,
} from "@/features/tickets/rules";
import type { Apartment, Measurement, Ticket } from "@/domain/types";
import { MEASUREMENT_INTERVAL, bucketize, countOutages } from "@/features/wlan/wlan";

const T0 = new Date(2026, 10, 28, 13, 0).getTime();

const apartment: Apartment = {
  id: "unt-1",
  ref: "LST-1",
  name: "Test Loft",
  building: "Test",
  city: "Berlin",
  occupancy: "belegt",
  monitoringActive: true,
  deviceId: "esp-1",
  temperatureC: 21,
  guestWorksFromFlat: true,
};

function measurement(slot: number, ok: boolean, device = "esp-1"): Measurement {
  const at = T0 + slot * MEASUREMENT_INTERVAL;
  return { id: `${device}-${slot}`, apartmentId: "unt-1", deviceId: device, measuredAt: at, receivedAt: at + 5_000, internetOk: ok, heartbeatAt: at };
}

function openTicket(): Ticket {
  const [ticket] = upsertWlanIncident([], apartment, [0, 1, 2].map((s) => measurement(s, false)), T0, 1);
  return requestHandover(ticket!, "property_management_de", T0, 45 * MINUTE);
}

const withRule = (t: Ticket): Ticket => ({
  ...t,
  responsibleTeam: "guest_comm_de_at",
  handover: { ...t.handover!, from: "guest_comm_de_at" },
  nextRule: { id: "stufe-1", stage: 1, label: "PM-Leitung", recipient: "pm_lead_de", isProposal: true },
});

describe("Vorfälle", () => {
  test("gleichzeitige Gerätemeldungen erzeugen kein doppeltes Ticket", () => {
    const first = upsertWlanIncident([], apartment, [measurement(0, false)], T0, 1);
    const second = upsertWlanIncident(first, apartment, [measurement(0, false, "esp-1b")], T0 + 1_000, 2);
    expect(second).toHaveLength(1);
    expect(second[0]!.triggeringMeasurementIds).toEqual(["esp-1-0", "esp-1b-0"]);
    expect(second[0]!.dueAt).toBe(first[0]!.dueAt);
  });

  test("Messlücken sind unbekannt und beenden keine Störung", () => {
    // fail, fail, Lücke, Lücke, fail
    const ms = [measurement(0, false), measurement(1, false), measurement(4, false)];
    const now = T0 + 4 * MEASUREMENT_INTERVAL + 10_000;
    const buckets = bucketize(ms, now, "24h").filter((b) => b.start >= T0);
    expect(buckets.slice(0, 5).map((b) => b.state)).toEqual(["fail", "fail", "unknown", "unknown", "fail"]);
    expect(countOutages(buckets)).toBe(1);
  });

  test("neue Anreise bewertet Priorität neu, bestätigtes P2 bleibt bei Funkstille", () => {
    const empty = { ...apartment, occupancy: "leer" as const };
    const [ticket] = upsertWlanIncident([], empty, [measurement(0, false)], T0, 1);
    expect(ticket!.priority).toBe("P3");
    expect(reassessPriority(ticket!, { ...empty, occupancy: "anreise" }, T0).priority).toBe("P2");

    const confirmed = { ...ticket!, priority: "P2" as const, priorityConfirmed: true };
    expect(reassessPriority(confirmed, empty, T0 + 60 * MINUTE).priority).toBe("P2");
  });
});

describe("Übergabe und Eskalation", () => {
  test("überfällige Übergabe eskaliert einmal, bisheriges Team bleibt verantwortlich", () => {
    const t = withRule(openTicket());
    expect(applyClock(t, T0 + 30 * MINUTE)).toBe(t);

    const escalated = applyClock(t, T0 + 46 * MINUTE);
    expect(escalated.escalatedTo).toBe("pm_lead_de");
    expect(escalated.responsibleTeam).toBe("guest_comm_de_at");

    const again = applyClock(escalated, T0 + 90 * MINUTE);
    expect(again.events.filter((e) => e.type === "eskaliert")).toHaveLength(1);
  });

  test("Teamwechsel erzeugt keine Eskalationsschleife und setzt die Frist nicht zurück", () => {
    const escalated = applyClock(withRule(openTicket()), T0 + 46 * MINUTE);
    const accepted = acceptHandover(escalated, T0 + 50 * MINUTE);
    expect(accepted.responsibleTeam).toBe("property_management_de");

    const backAgain = requestHandover(accepted, "guest_comm_de_at", T0 + 60 * MINUTE, 10 * MINUTE);
    const later = applyClock(backAgain, T0 + 120 * MINUTE);
    expect(later.events.filter((e) => e.type === "eskaliert")).toHaveLength(1);
    expect(later.dueAt).toBe(escalated.dueAt);
  });
});

describe("Inbox-Einstellungen", () => {
  const guestComm = (): Ticket => ({
    ...upsertWlanIncident([], apartment, [measurement(0, false)], T0, 1)[0]!,
    responsibleTeam: "guest_comm_de_at",
    assignee: "Lena Hartmann",
  });

  test("Teamauswahl fragt Übergabe an, nächster Workflow zeigt Frist und Leitung", () => {
    const t = changeTeam(guestComm(), "property_management_de", "Lena Hartmann", T0);
    expect(t.responsibleTeam).toBe("guest_comm_de_at");
    expect(t.handover?.to).toBe("property_management_de");
    expect(nextWorkflow(t)).toMatchObject({ at: T0 + 30 * MINUTE, fired: false });

    const fired = applyClock(t, T0 + 31 * MINUTE);
    expect(fired.escalatedTo).toBe("pm_lead_de");
    expect(nextWorkflow(fired)?.fired).toBe(true);
  });

  test("Zurück zum eigenen Team zieht die offene Anfrage zurück", () => {
    const requested = changeTeam(guestComm(), "property_management_de", "Lena Hartmann", T0);
    const withdrawn = changeTeam(requested, "guest_comm_de_at", "Lena Hartmann", T0 + MINUTE);
    expect(withdrawn.handover).toBeUndefined();
    expect(nextWorkflow(withdrawn)).toBeUndefined();
    expect(applyClock(withdrawn, T0 + 60 * MINUTE).escalatedTo).toBeUndefined();
  });

  test("Annahme entfernt den Bearbeiter des alten Teams", () => {
    const accepted = acceptHandover(changeTeam(guestComm(), "property_management_de", "Lena Hartmann", T0), T0 + MINUTE);
    expect(accepted.responsibleTeam).toBe("property_management_de");
    expect(accepted.assignee).toBeUndefined();
    expect(nextWorkflow(accepted)).toBeUndefined();

    const mine = assign(accepted, "Sophie Wendt", "Sophie Wendt", T0 + 2 * MINUTE);
    expect(mine.assignee).toBe("Sophie Wendt");
    expect(mine.events.at(-1)).toMatchObject({ type: "zugewiesen", by: "Sophie Wendt" });
  });
});

describe("Abschluss", () => {
  test("drei gute Kontrolltests in Folge plus Gastinformation erlauben den Abschluss", () => {
    let t = openTicket();
    t = recordControlTest(t, true, T0);
    t = recordControlTest(t, true, T0);
    t = recordControlTest(t, false, T0);
    expect(t.controlTestsPassed).toBe(0);

    t = recordControlTest(recordControlTest(recordControlTest(t, true, T0), true, T0), true, T0);
    expect(closeBlockers(t)).toEqual(["Gast noch nicht informiert"]);
    expect(closeTicket(t, T0).stage).not.toBe("abgeschlossen");

    t = markGuestInformed(t, T0);
    expect(closeTicket(t, T0).stage).toBe("abgeschlossen");
  });
});
