import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import Loader from "@/components/loader";
import { SensorCard } from "@/features/devices/sensor-card";
import { PageHeader } from "@/ui/page";
import { Button, Card } from "@/ui/primitives";

export const Route = createFileRoute("/devices")({
  component: DevicesPage,
});

/** Echte Uhr, nicht die Demo-Uhr: diese Seite zeigt Live-Daten. */
function useNow(intervalMs = 10_000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function RegisterForm() {
  const register = useMutation(api.sensors.register);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await register({ name });
      toast.success(`${name.trim()} registriert. URL kopieren und auf das Gerät spielen.`);
      setName("");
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
        <Button type="submit" disabled={busy || !name.trim()}>
          Gerät registrieren
        </Button>
      </form>
    </Card>
  );
}

function DevicesPage() {
  const sensors = useQuery(api.sensors.list);
  const now = useNow();

  return (
    <>
      <PageHeader
        live
        title="Geräte"
        subtitle="Echte Sensoren. Jedes registrierte Gerät bekommt eine eigene URL und schickt seine Messungen per POST dorthin."
      />
      <RegisterForm />
      {sensors === undefined ? (
        <Loader />
      ) : sensors.length === 0 ? (
        <p className="text-[14px] text-sa-muted">Noch kein Gerät registriert.</p>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {sensors.map((s) => (
            <SensorCard key={s._id} sensor={s} now={now} />
          ))}
        </div>
      )}
    </>
  );
}
