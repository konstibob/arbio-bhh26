import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";

import { describeCondition, dayStrip, type Condition, type Tone } from "@/features/apartments/condition";
import {
  APARTMENTS,
  CURRENT_USER,
  DEMO_HORIZON,
  DEMO_HUMIDITY,
  DEMO_NOW,
  INITIAL_MESSAGES,
  INITIAL_TICKETS,
  measurementsFor,
} from "@/domain/demo-data";
import { appApartment, isCity, toMeasurements, useLiveData, type LiveUnit } from "@/domain/live";
import {
  acceptHandover,
  addNote,
  applyClock,
  assign,
  changeTeam,
  closeTicket,
  markGuestInformed,
  orderTechnician,
  recordControlTest,
  setPriority,
} from "@/features/tickets/rules";
import type { Apartment, GuestMessage, Measurement, Priority, Team, Ticket } from "@/domain/types";
import { sensorHealth, type SensorHealth } from "@/features/devices/sensor-health";
import { useWorkflowThresholds } from "@/features/workflows/thresholds";
import { APP_LANG_KEY, readInitialLanguage, tx, type Language } from "@/domain/i18n";
import { receivedBy } from "@/features/wlan/wlan";

export type SpeechLanguage = Language;

interface State {
  now: number;
  tickets: Ticket[];
  messages: GuestMessage[];
}

type Action =
  | { type: "tick"; now: number }
  | { type: "advance"; ms: number }
  | { type: "reset" }
  | { type: "accept"; ticketId: number }
  | { type: "technician"; ticketId: number }
  | { type: "guestInformed"; ticketId: number }
  | { type: "controlTest"; ticketId: number; ok: boolean }
  | { type: "close"; ticketId: number }
  | { type: "team"; ticketId: number; team: Team }
  | { type: "assign"; ticketId: number; assignee?: string }
  | { type: "priority"; ticketId: number; priority: Priority }
  /** Übergabe bestätigen und selbst bearbeiten. */
  | { type: "takeOver"; ticketId: number }
  | { type: "reply"; ticketId: number; body: string }
  | { type: "note"; ticketId: number; body: string };

const initialState: State = { now: DEMO_NOW, tickets: INITIAL_TICKETS, messages: INITIAL_MESSAGES };

const ME = CURRENT_USER.name;

function reducer(state: State, action: Action): State {
  // Nutzeraktionen: neue Ereignisse ohne Absender gehen auf die aktuelle Person.
  const update = (id: number, fn: (t: Ticket) => Ticket) => ({
    ...state,
    tickets: state.tickets.map((t) => {
      if (t.id !== id) return t;
      const next = fn(t);
      return next === t
        ? t
        : { ...next, events: next.events.map((e, i) => (i < t.events.length || e.by ? e : { ...e, by: ME })) };
    }),
  });
  switch (action.type) {
    case "tick": {
      const now = Math.min(DEMO_HORIZON, action.now);
      return { ...state, now, tickets: state.tickets.map((t) => applyClock(t, now)) };
    }
    case "advance": {
      const now = Math.min(DEMO_HORIZON, state.now + action.ms);
      return { ...state, now, tickets: state.tickets.map((t) => applyClock(t, now)) };
    }
    case "reset":
      return { ...initialState, now: Date.now() };
    case "accept":
      return update(action.ticketId, (t) => acceptHandover(t, state.now, ME));
    case "technician":
      return update(action.ticketId, (t) => orderTechnician(t, state.now));
    case "guestInformed":
      return update(action.ticketId, (t) => markGuestInformed(t, state.now));
    case "controlTest":
      return update(action.ticketId, (t) => recordControlTest(t, action.ok, state.now));
    case "close":
      return update(action.ticketId, (t) => closeTicket(t, state.now));
    case "team":
      return update(action.ticketId, (t) => changeTeam(t, action.team, ME, state.now));
    case "assign":
      return update(action.ticketId, (t) => assign(t, action.assignee, ME, state.now));
    case "priority":
      return update(action.ticketId, (t) => setPriority(t, action.priority, ME, state.now));
    case "takeOver":
      return update(action.ticketId, (t) => assign(acceptHandover(t, state.now, ME), ME, ME, state.now));
    case "note":
      return update(action.ticketId, (t) => addNote(t, action.body, ME, state.now));
    case "reply":
      return {
        ...state,
        messages: [...state.messages, { ticketId: action.ticketId, at: state.now, from: "team", by: ME, body: action.body }],
      };
  }
}

const Ctx = createContext<{
  state: State;
  dispatch: (a: Action) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  speechLanguage: SpeechLanguage;
  setSpeechLanguage: (lang: SpeechLanguage) => void;
} | null>(null);

export function SensarbioProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [language, setLanguageState] = useState<Language>(readInitialLanguage);

  useEffect(() => {
    const id = setInterval(() => dispatch({ type: "tick", now: Date.now() }), 10_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(APP_LANG_KEY, lang);
    }
  };

  return (
    <Ctx.Provider
      value={{
        state,
        dispatch,
        language,
        setLanguage,
        speechLanguage: language,
        setSpeechLanguage: setLanguage,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useSensarbio() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSensarbio outside SensarbioProvider");
  return ctx;
}

export function useI18n() {
  const { language, setLanguage } = useSensarbio();
  return {
    lang: language,
    setLanguage,
    t: (de: string, en: string) => tx(language, de, en),
  };
}

export interface ApartmentView extends Apartment {
  condition: Condition;
  healthRows: { id: string; name: string; hardwareId?: string; health: SensorHealth; demo?: boolean }[];
  strip: Tone[];
  openTicket?: Ticket;
  /** In der App angelegt (Convex) statt Demo-Apartment. */
  createdInApp: boolean;
  /** Gesetzt, wenn ein echtes Gerät zugeordnet ist: Zustand kommt dann aus dessen Messungen und der echten Uhr. */
  live?: { now: number; sensors: LiveUnit["sensors"] };
}

function noDeviceCondition(lang: Language): Condition {
  return {
    status: "inaktiv",
    tone: "idle",
    label: tx(lang, "Kein Gerät", "No device"),
    detail: tx(lang, "Auf der Geräte-Seite ein Gerät zuordnen", "Assign a device on the Devices page"),
  };
}

/** Demo-Apartments plus in der App angelegte; mit zugeordnetem Gerät zählen dessen echte Messungen. */
export function useApartments(): ApartmentView[] {
  const { state, language } = useSensarbio();
  const { now: realNow, units, live, sensors } = useLiveData();
  const thresholds = useWorkflowThresholds();
  return useMemo(() => {
    const view = (base: Apartment, createdInApp: boolean): ApartmentView => {
      const liveUnit = live.get(base.id);
      const a = liveUnit ? { ...base, monitoringActive: true } : base;
      const now = liveUnit ? realNow : state.now;
      const measurements: Measurement[] = liveUnit ? toMeasurements(liveUnit) : receivedBy(measurementsFor(a.id), now);
      const condition = createdInApp && !liveUnit ? noDeviceCondition(language) : describeCondition(a, measurements, now, thresholds.heartbeatTimeoutMs, language);
      const assigned = (sensors ?? []).filter(s => s.unitExternalId === a.id);
      const sending = !["inaktiv", "kein_signal"].includes(condition.status);
      const demoHealth: SensorHealth = {
        sending, wifi: !sending ? "unknown" : condition.status === "gestoert" ? "off" : condition.status === "instabil" ? "weak" : "good",
        temperature: sending ? a.temperatureC : undefined,
        humidity: sending ? DEMO_HUMIDITY[a.id] : undefined,
      };
      return {
        ...a, condition,
        healthRows: assigned.length ? assigned.map(s => ({ id: s._id, name: s.name, hardwareId: s.hardwareId, health: sensorHealth(s, realNow, thresholds) }))
          : liveUnit || createdInApp ? [] : [{ id: a.deviceId, name: a.deviceId, demo: true, health: demoHealth }],
        strip: dayStrip(measurements, now),
        openTicket: state.tickets.find((t) => t.apartmentId === a.id && t.stage !== "abgeschlossen"),
        createdInApp,
        live: liveUnit && { now: realNow, sensors: liveUnit.sensors },
      };
    };
    const created = (units ?? []).filter((u) => u.createdInApp).flatMap((u) => (isCity(u.city) ? [{ ...u, city: u.city }] : []));
    return [
      ...APARTMENTS.map((a) => view(a, false)),
      ...created.map((u) => view(appApartment(u, live.get(u.externalId)), true)),
    ];
  }, [state.now, state.tickets, language, realNow, units, live, sensors, thresholds]);
}
