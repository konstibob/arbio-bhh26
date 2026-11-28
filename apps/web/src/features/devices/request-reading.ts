import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";
import { useState } from "react";
import { toast } from "sonner";

export function useRequestReading() {
  const update = useMutation(api.sensors.foundNearby);
  const sensors = useQuery(api.sensors.list);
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
      if (!hit) {
        const lastUpload = sensors?.find(s => s.hardwareId === hardwareId)?.lastSeenAt;
        if (lastUpload && Date.now() - lastUpload <= HEARTBEAT_TIMEOUT) {
          toast.info("Cloud-Daten kommen an. Der lokale Direktabruf ist gerade nicht erreichbar.", {
            description: "Der nächste reguläre Upload erscheint automatisch. Für ↻ müssen Mac und ESP im WLAN direkt miteinander kommunizieren können.",
          });
        } else {
          toast.error("Kein aktueller Sensorwert über das lokale WLAN.", {
            description: "Stromversorgung und WLAN-Verbindung des ESP prüfen.",
          });
        }
        return;
      }
      if (!Number.isSafeInteger(hit.observedAt)) throw Error();
      await update(hit);
      toast.success("WLAN-Abruf gespeichert");
    } catch { toast.error("Sensordaten konnten nicht abgerufen werden."); }
    finally { setBusy(false); }
  };
  return { request, busy };
}
