import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { useNow, type UnitRow } from "@/domain/live";
import { ENV } from "../env";
import { SensorCard } from "@/features/devices/sensor-card";
import { UnitSelect } from "@/features/devices/unit-select";
import { PageHeader } from "@/ui/page";
import { Button, Card } from "@/ui/primitives";

export const Route = createFileRoute("/devices")({
  component: DevicesPage,
});

function RegisterForm({ units }: { units: UnitRow[] | undefined }) {
  const register = useMutation(api.sensors.register);
  const [name, setName] = useState("");
  const [unitExternalId, setUnitExternalId] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await register({ name, unitExternalId });
      toast.success(`${name.trim()} registriert. URL kopieren und auf das Gerät spielen.`);
      setName("");
      setUnitExternalId(undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Registrieren fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-6 p-5">
      <form onSubmit={submit} className="flex items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Gerätename, z. B. ESP Lindenhof Loft 31"
          maxLength={80}
          className="min-w-0 flex-1 rounded-full border border-sa-line bg-sa-bg px-4 py-2 text-[14px] outline-none focus:border-sa-ink/40"
        />
        <UnitSelect units={units} value={unitExternalId} onChange={setUnitExternalId} className="w-[300px]" />
        <Button type="submit" disabled={busy || !name.trim()}>
          Gerät registrieren
        </Button>
      </form>
    </Card>
  );
}

function DiscoverSensors() {
  const register = useMutation(api.sensors.foundNearby);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [showCommand, setShowCommand] = useState(false);
  const command = `bun run devices:discover ${ENV.VITE_CONVEX_URL}`;
  const search = async () => {
    if (!import.meta.env.DEV) { setShowCommand(!showCommand); return; }
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/__arbio/discover", { method: "POST", headers: { "X-Arbio-Search": "1" } });
      if (!response.ok) throw Error("Lokale Suche fehlgeschlagen.");
      const hits = await response.json();
      for (const hit of hits) await register(hit);
      setMessage(hits.length ? `Messwerte von ${hits.length} Gerät(en) empfangen.` : "Keine Arbio-Sensoren im lokalen WLAN gefunden.");
    } catch { setShowCommand(true); setMessage("Die lokale Suche ist hier nicht erreichbar."); }
    finally { setBusy(false); }
  };
  return <div className="mb-4 grid justify-items-start gap-2">
    <Button type="button" disabled={busy} onClick={search}>{busy ? "Suche läuft …" : "Im WLAN suchen"}</Button>
    {message && <p role="status" className="text-sm text-sa-muted">{message}</p>}
    {showCommand && <div className="text-sm text-sa-muted">Auf einem Rechner im Sensor-WLAN im Projektordner ausführen:
      <code className="mt-1 block select-all break-all">{command}</code></div>}
  </div>;
}

function DevicesPage() {
  const sensors = useQuery(api.sensors.list);
  const units = useQuery(api.units.list);
  const now = useNow();

  return (
    <>
      <PageHeader
        live
        title="Geräte"
        subtitle="Arbio-Sensoren finden und einer Wohnung zuordnen."
      />
      <DiscoverSensors />
      <RegisterForm units={units} />
      {sensors === undefined ? (
        <LiveLoader />
      ) : sensors.length === 0 ? (
        <p className="text-[14px] text-sa-muted">Noch kein Gerät registriert.</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {sensors.map((s) => (
            <SensorCard key={s._id} sensor={s} units={units} now={now} />
          ))}
        </div>
      )}
    </>
  );
}
