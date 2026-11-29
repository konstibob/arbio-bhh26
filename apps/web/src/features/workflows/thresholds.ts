import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useQuery } from "convex/react";
import { MINUTE } from "@/domain/format";

export interface LiveThresholds {
  heartbeatTimeoutMs: number;
  weakRssiDbm: number;
  coldAlertTempC: number;
  minTempStayC: number;
  hotAlertTempC: number;
  humidityWarnPct: number;
  humidityAlertPct: number;
  controlTestsRequired: number;
  handoverAcceptMin: number;
}

export const DEFAULT_LIVE_THRESHOLDS: LiveThresholds = {
  heartbeatTimeoutMs: 9 * MINUTE,
  weakRssiDbm: -70,
  coldAlertTempC: 15,
  minTempStayC: 18,
  hotAlertTempC: 25,
  humidityWarnPct: 60,
  humidityAlertPct: 70,
  controlTestsRequired: 3,
  handoverAcceptMin: 30,
};

/** Liest die in Convex gespeicherten Richtwerte; während des Ladens gelten die Standardwerte. */
export function useWorkflowThresholds(): LiveThresholds {
  const configs = useQuery(api.workflows.getConfigs);
  if (!configs) return DEFAULT_LIVE_THRESHOLDS;
  const w = configs.wlan.thresholds;
  const h = configs.heating.thresholds;
  return {
    heartbeatTimeoutMs: (w.heartbeatTimeoutMin ?? 9) * MINUTE,
    weakRssiDbm: w.weakRssiDbm ?? -70,
    coldAlertTempC: h.coldAlertTempC ?? 15,
    minTempStayC: h.minTempStayC ?? 18,
    hotAlertTempC: h.hotAlertTempC ?? 25,
    humidityWarnPct: h.humidityWarnPct ?? 60,
    humidityAlertPct: h.humidityAlertPct ?? 70,
    controlTestsRequired: w.controlTestsRequired ?? 3,
    handoverAcceptMin: w.handoverAcceptMin ?? 30,
  };
}
