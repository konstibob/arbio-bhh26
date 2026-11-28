import { createContext, useContext, useMemo, useReducer, type ReactNode } from "react";

import { describeCondition, dayStrip, type Condition, type Tone } from "@/features/apartments/condition";
import { APARTMENTS, DEMO_HORIZON, DEMO_NOW, INITIAL_TICKETS, measurementsFor } from "@/domain/demo-data";
import {
  acceptHandover,
  applyClock,
  closeTicket,
  markGuestInformed,
  orderTechnician,
  recordControlTest,
} from "@/features/tickets/rules";
import type { Apartment, Ticket } from "@/domain/types";
import { receivedBy } from "@/features/wlan/wlan";

interface State {
  now: number;
  tickets: Ticket[];
}

type Action =
  | { type: "advance"; ms: number }
  | { type: "reset" }
  | { type: "accept"; ticketId: number }
  | { type: "technician"; ticketId: number }
  | { type: "guestInformed"; ticketId: number }
  | { type: "controlTest"; ticketId: number; ok: boolean }
  | { type: "close"; ticketId: number };

const initialState: State = { now: DEMO_NOW, tickets: INITIAL_TICKETS };

function reducer(state: State, action: Action): State {
  const update = (id: number, fn: (t: Ticket) => Ticket) => ({
    ...state,
    tickets: state.tickets.map((t) => (t.id === id ? fn(t) : t)),
  });
  switch (action.type) {
    case "advance": {
      const now = Math.min(DEMO_HORIZON, state.now + action.ms);
      return { now, tickets: state.tickets.map((t) => applyClock(t, now)) };
    }
    case "reset":
      return initialState;
    case "accept":
      return update(action.ticketId, (t) => acceptHandover(t, state.now));
    case "technician":
      return update(action.ticketId, (t) => orderTechnician(t, state.now));
    case "guestInformed":
      return update(action.ticketId, (t) => markGuestInformed(t, state.now));
    case "controlTest":
      return update(action.ticketId, (t) => recordControlTest(t, action.ok, state.now));
    case "close":
      return update(action.ticketId, (t) => closeTicket(t, state.now));
  }
}

const Ctx = createContext<{ state: State; dispatch: (a: Action) => void } | null>(null);

export function SensarbioProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>;
}

export function useSensarbio() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSensarbio outside SensarbioProvider");
  return ctx;
}

export interface ApartmentView extends Apartment {
  condition: Condition;
  strip: Tone[];
  openTicket?: Ticket;
}

export function useApartments(): ApartmentView[] {
  const { state } = useSensarbio();
  return useMemo(
    () =>
      APARTMENTS.map((a) => {
        const measurements = receivedBy(measurementsFor(a.id), state.now);
        return {
          ...a,
          condition: describeCondition(a, measurements, state.now),
          strip: dayStrip(measurements, state.now),
          openTicket: state.tickets.find((t) => t.apartmentId === a.id && t.stage !== "abgeschlossen"),
        };
      }),
    [state.now, state.tickets],
  );
}
