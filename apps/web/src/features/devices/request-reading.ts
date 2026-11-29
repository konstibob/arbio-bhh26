import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { useI18n } from "@/domain/store";
import { HEARTBEAT_TIMEOUT } from "@/features/wlan/wlan";
import { useState } from "react";
import { toast } from "sonner";

export function useRequestReading() {
  const { t } = useI18n();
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
          toast.info(
            t(
              "Cloud-Daten kommen an. Der lokale Direktabruf ist gerade nicht erreichbar.",
              "Cloud data is arriving. Direct local polling is currently unreachable.",
            ),
            {
              description: t(
                "Der nächste reguläre Upload erscheint automatisch. Für ↻ müssen Mac und ESP im WLAN direkt miteinander kommunizieren können.",
                "The next regular upload will appear automatically. Direct refresh requires your Mac and ESP to communicate on the same Wi-Fi.",
              ),
            },
          );
        } else {
          toast.error(
            t(
              "Kein aktueller Sensorwert über das lokale WLAN.",
              "No recent sensor reading over local Wi-Fi.",
            ),
            {
              description: t(
                "Stromversorgung und WLAN-Verbindung des ESP prüfen.",
                "Check the ESP's power supply and Wi-Fi connection.",
              ),
            },
          );
        }
        return;
      }
      if (!Number.isSafeInteger(hit.observedAt)) throw Error();
      await update(hit);
      toast.success(t("WLAN-Abruf gespeichert", "Wi-Fi reading saved"));
    } catch { toast.error(t("Sensordaten konnten nicht abgerufen werden.", "Could not fetch sensor data.")); }
    finally { setBusy(false); }
  };
  return { request, busy };
}
