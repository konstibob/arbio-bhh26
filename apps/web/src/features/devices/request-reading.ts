import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";

export function useRequestReading() {
  const update = useMutation(api.sensors.foundNearby);
  const [busy, setBusy] = useState(false);
  const request = async (hardwareId: string) => {
    setBusy(true);
    try {
      const response = await fetch(`/__arbio/discover?hardwareId=${encodeURIComponent(hardwareId)}`, {
        method: "POST", headers: { "X-Arbio-Search": "1" }, signal: AbortSignal.timeout(12500),
      });
      if (!response.ok) throw Error();
      const devices = await response.json();
      const hit = devices.find((d: { hardwareId: string }) => d.hardwareId === hardwareId);
      if (!hit) { toast.error("Sensor antwortet im lokalen WLAN nicht."); return; }
      await update(hit);
      toast.success("Aktuelle Sensordaten empfangen");
    } catch { toast.error("Sensordaten konnten nicht abgerufen werden."); }
    finally { setBusy(false); }
  };
  return { request, busy };
}
