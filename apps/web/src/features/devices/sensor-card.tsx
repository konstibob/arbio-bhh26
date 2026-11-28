import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { Check, Copy, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { UnitRow } from "@/domain/live";
import { sensorHealth } from "./sensor-health";
import { SensorStatus } from "./sensor-status";
import { useRequestReading } from "./request-reading";
import { formatDateTime } from "@/domain/format";
import { Button, Card, KeyValue, MonoLabel } from "@/ui/primitives";

import { UnitSelect } from "./unit-select";

type Sensor = FunctionReturnType<typeof api.sensors.list>[number];

const EXAMPLE_BODY = '{"internetOk": true, "temperatureC": 21.4}';

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="grid gap-1.5">
      <MonoLabel>{label}</MonoLabel>
      <div className="flex items-start gap-2 rounded-xl bg-sa-bg px-3 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-[12px]">{value}</code>
        <button type="button" onClick={copy} title="Kopieren" className="shrink-0 text-sa-muted hover:text-sa-ink">
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </div>
    </div>
  );
}

function ReadingsTable({ sensorId }: { sensorId: Sensor["_id"] }) {
  const rows = useQuery(api.sensors.readings, { sensorId, limit: 100, includeLan: true });
  if (rows === undefined) return <p className="px-4 py-3 text-[13px] text-sa-muted">Lade Messungen …</p>;
  if (rows.length === 0) return <p className="px-4 py-3 text-[13px] text-sa-muted">Noch keine Messungen.</p>;
  return (
    <div className="max-h-[360px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-sa-card text-left font-mono text-[11px] tracking-wide text-sa-muted uppercase">
          <tr className="border-b border-sa-line">
            <th className="px-4 py-2 font-normal">Messung / Abruf</th>
            <th className="px-4 py-2 font-normal">Empfangen</th>
            <th className="px-4 py-2 font-normal">Internettest</th>
            <th className="px-4 py-2 font-normal">Temperatur</th>
            <th className="px-4 py-2 font-normal">Weitere Felder</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._id} className="border-b border-sa-line/70 last:border-b-0">
              <td className="px-4 py-1.5">
                {formatDateTime(r.measuredAt ?? r.observedAt)}
                {r.source === "lan" && <span className="block text-[11px] text-sa-muted"
                  title="Zeit der Antwort im WLAN. Der ESP aktualisiert seine Klimawerte einmal pro Minute.">WLAN-Abruf</span>}
              </td>
              <td className="px-4 py-1.5 text-sa-muted">{formatDateTime(r.receivedAt)}</td>
              <td className={cn("px-4 py-1.5", r.internetOk === false && "font-medium text-sa-red", r.internetOk && "text-[#2f6634]")}>
                {r.internetOk === undefined ? "–" : r.internetOk ? "Erfolgreich" : "Fehlgeschlagen"}
              </td>
              <td className="px-4 py-1.5">{r.temperatureC === undefined ? "–" : `${r.temperatureC.toFixed(1)} °C`}</td>
              <td className="px-4 py-1.5 font-mono text-[12px] text-sa-muted">
                {r.extra ? Object.entries(r.extra).map(([k, v]) => `${k}=${String(v)}`).join("  ") : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const degrees = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function TemperatureCalibration({ sensor }: { sensor: Sensor }) {
  const saveOffset = useMutation(api.sensors.setTemperatureOffset);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = sensor.temperatureOffsetC;
  const text = draft ?? (saved === undefined ? "" : degrees.format(saved));
  const offset = /^[+-]?(?:\d+(?:[.,]\d?)?|[.,]\d)$/.test(text.trim()) ? Number(text.replace(",", ".")) : NaN;
  const valid = Number.isSafeInteger(offset * 10);
  const id = `temperature-offset-${sensor._id}`;

  return (
    <form className="grid gap-1.5" onSubmit={async (event) => {
      event.preventDefault();
      if (!valid || saving || offset === saved) return;
      setSaving(true);
      try {
        await saveOffset({ sensorId: sensor._id, offsetC: offset });
        setDraft(null);
        toast.success("Temperatur-Offset gespeichert");
      } catch {
        toast.error("Temperatur-Offset konnte nicht gespeichert werden.");
      } finally {
        setSaving(false);
      }
    }}>
      <label htmlFor={id} className="text-[13px] font-medium">Temperatur-Offset (°C)</label>
      <div className="flex items-center gap-2">
        <input id={id} type="text" inputMode="decimal" value={text} disabled={saving}
          className="w-24 rounded-lg border border-sa-line px-3 py-1.5 text-sm tabular-nums"
          onChange={event => setDraft(event.target.value)} aria-describedby={`${id}-preview`}
          aria-invalid={draft !== null && !valid} />
        <Button type="submit" variant="ghost" disabled={saving || !valid || offset === saved}>
          {saving ? "Speichert …" : "Speichern"}
        </Button>
      </div>
      <p id={`${id}-preview`} className="text-[12px] text-sa-muted" aria-live="polite">
        {!valid && draft !== null ? "Bitte eine Zahl mit höchstens einer Nachkommastelle eingeben."
          : valid && sensor.rawTemperatureC !== undefined
            ? `Rohwert ${degrees.format(sensor.rawTemperatureC)} °C → Anzeige ${degrees.format(Math.round((sensor.rawTemperatureC + offset) * 10) / 10)} °C`
            : "Vorschau ab der ersten Temperaturmessung."}
      </p>
    </form>
  );
}

/** Ein registriertes Gerät: Empfangs-URL, letzter Stand und die neuesten Messungen. */
export function SensorCard({ sensor, units, now }: { sensor: Sensor; units: UnitRow[] | undefined; now: number }) {
  const remove = useMutation(api.sensors.remove);
  const assign = useMutation(api.sensors.assign);
  const [showReadings, setShowReadings] = useState(false);
  const [sending, setSending] = useState(false);

  const { request } = useRequestReading();
  const { latest } = sensor;

  const sendTest = async () => {
    if (!sensor.ingestUrl) return;
    setSending(true);
    try {
      const res = await fetch(sensor.ingestUrl, { method: "POST", body: JSON.stringify({ test: true }) });
      const body = (await res.json()) as { ok: boolean; error?: string };
      if (body.ok) toast.success("Testmessung angekommen");
      else toast.error(body.error ?? `Fehler ${res.status}`);
    } catch {
      toast.error("Server nicht erreichbar");
    } finally {
      setSending(false);
    }
  };

  const changeUnit = async (unitExternalId: string | undefined) => {
    try {
      await assign({ sensorId: sensor._id, unitExternalId });
      toast.success(unitExternalId ? "Wohnung zugeordnet" : "Zuordnung entfernt");
      if (unitExternalId && sensor.hardwareId && import.meta.env.DEV) await request(sensor.hardwareId);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Zuordnen fehlgeschlagen");
    }
  };

  const confirmRemove = async () => {
    if (!window.confirm(`„${sensor.name}“ und alle Messungen löschen? Die URL funktioniert danach nicht mehr.`)) return;
    await remove({ sensorId: sensor._id });
    toast.success(`${sensor.name} gelöscht`);
  };

  return (
    <Card className="overflow-hidden">
      <div className="grid gap-5 p-5">
        <div className="flex items-center gap-3">
          <h2 className="text-[17px]">{sensor.name}</h2>
          <button
            type="button"
            onClick={confirmRemove}
            title="Gerät löschen"
            className="ml-auto rounded-full p-1.5 text-sa-muted hover:bg-sa-chip hover:text-sa-red"
          >
            <Trash2 className="size-4" />
          </button>
        </div>

        <SensorStatus health={sensorHealth(sensor, now)} hardwareId={sensor.hardwareId} />
        {sensor.discoveredAt && !sensor.fingerprint && <p className="text-xs text-sa-muted">Testfirmware · Messwerte über lokalen Abruf</p>}
        <KeyValue
          rows={[
            {
              label: "Wohnung",
              value: (
                <div className="flex items-center gap-3">
                  <UnitSelect units={units} value={sensor.unitExternalId} onChange={changeUnit} className="py-1 text-[13px]" />
                  {sensor.unit && (
                    <Link
                      to="/apartments/$apartmentId"
                      params={{ apartmentId: sensor.unit.externalId }}
                      search={{ from: "apartments" }}
                      className="text-[13px] text-sa-muted hover:text-sa-ink"
                    >
                      Öffnen
                    </Link>
                  )}
                </div>
              ),
            },
            { label: "Letzter Cloud-Upload", value: sensor.lastSeenAt ? formatDateTime(sensor.lastSeenAt) : "Noch keiner" },
            { label: "Letzte Antwort im WLAN", value: sensor.discoveredAt ? formatDateTime(sensor.discoveredAt) : "Noch keine", hidden: !sensor.hardwareId },
            {
              label: "Internettest",
              value: latest?.internetOk === undefined ? "–" : latest.internetOk ? "Erfolgreich" : "Fehlgeschlagen",
              hidden: !latest,
            },
            { label: "Registriert", value: formatDateTime(sensor._creationTime) },
          ]}
        />

        <TemperatureCalibration sensor={sensor} />
        {sensor.ingestUrl && (
          <>
            <CopyField label="Empfangs-URL (POST)" value={sensor.ingestUrl} />
            <CopyField
              label="Beispiel"
              value={`curl -X POST ${sensor.ingestUrl} -H 'Content-Type: application/json' -d '${EXAMPLE_BODY}'`}
            />
          </>
        )}
        <div className="flex gap-2">
          {sensor.ingestUrl && <Button onClick={sendTest} disabled={sending}>
            {sending ? "Sende …" : "Testmessung senden"}
          </Button>}
          <Button variant="ghost" onClick={() => setShowReadings((v) => !v)}>
            {showReadings ? "Messungen ausblenden" : "Messungen anzeigen"}
          </Button>
        </div>
      </div>
      {showReadings && (
        <div className="border-t border-sa-line">
          <ReadingsTable sensorId={sensor._id} />
        </div>
      )}
    </Card>
  );
}
