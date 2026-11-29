import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { Check, Copy, ExternalLink, Link2, Minus, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { UnitRow } from "@/domain/live";
import { formatDateTime } from "@/domain/format";
import { humidityDrops, sensorHealth, temperatureBand } from "./sensor-health";
import { useRequestReading } from "./request-reading";
import { UnitSelect } from "./unit-select";
import { useWorkflowThresholds } from "@/features/workflows/thresholds";
import { Button, Card } from "@/ui/primitives";

type Sensor = FunctionReturnType<typeof api.sensors.list>[number];

const degrees = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signedDegrees = new Intl.NumberFormat("de-DE", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

function ReadingsTable({ sensorId }: { sensorId: Sensor["_id"] }) {
  const rows = useQuery(api.sensors.readings, { sensorId, limit: 100, includeLan: true });
  if (rows === undefined) return <p className="px-4 py-3 text-[13px] text-sa-muted">Lade Messungen …</p>;
  if (rows.length === 0) return <p className="px-4 py-3 text-[13px] text-sa-muted">Noch keine Messungen.</p>;
  return (
    <div className="max-h-[320px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-sa-card text-left font-mono text-[11px] tracking-wide text-sa-muted uppercase">
          <tr className="border-b border-sa-line">
            <th className="px-4 py-2 font-normal">Messzeit</th>
            <th className="px-4 py-2 font-normal">Internet</th>
            <th className="px-4 py-2 font-normal">Temperatur</th>
            <th className="px-4 py-2 font-normal">Feuchtigkeit</th>
            <th className="px-4 py-2 font-normal">RSSI</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r._id} className="border-b border-sa-line/70 last:border-b-0">
              <td className="px-4 py-1.5">
                {formatDateTime(r.measuredAt ?? r.observedAt)}
                {r.source === "lan" && (
                  <span
                    className="block text-[11px] text-sa-muted"
                    title="Zeit der Antwort im WLAN. Der ESP aktualisiert seine Klimawerte einmal pro Minute."
                  >
                    WLAN-Abruf
                  </span>
                )}
              </td>
              <td className={cn("px-4 py-1.5", r.internetOk === false && "font-medium text-sa-red", r.internetOk && "text-[#2f6634]")}>
                {r.internetOk === undefined ? "–" : r.internetOk ? "OK" : "Fehler"}
              </td>
              <td className="px-4 py-1.5 tabular-nums">{r.temperatureC === undefined ? "–" : `${degrees.format(r.temperatureC)} °C`}</td>
              <td className="px-4 py-1.5 text-sa-muted tabular-nums">
                {typeof r.extra?.humidityPct === "number" ? `${Math.round(r.extra.humidityPct)} %` : "–"}
              </td>
              <td className="px-4 py-1.5 font-mono text-[12px] text-sa-muted tabular-nums">
                {typeof r.extra?.rssi === "number" ? `${r.extra.rssi} dBm` : "–"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Kompakter − / + Stepper für den Temperatur-Offset mit Auto-Save. */
function OffsetStepper({ sensor }: { sensor: Sensor }) {
  const saveOffset = useMutation(api.sensors.setTemperatureOffset);
  const saved = sensor.temperatureOffsetC ?? 0;
  const [localOffset, setLocalOffset] = useState(saved);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocalOffset(saved);
  }, [saved]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const step = (delta: number) => {
    const next = Math.round((localOffset + delta) * 10) / 10;
    if (next < -15 || next > 15) return;
    setLocalOffset(next);
    setStatus("saving");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      try {
        await saveOffset({ sensorId: sensor._id, offsetC: next });
        setStatus("saved");
        setTimeout(() => setStatus("idle"), 1400);
      } catch {
        setStatus("idle");
        setLocalOffset(saved);
        toast.error("Temperatur-Offset konnte nicht gespeichert werden.");
      }
    }, 400);
  };

  const title =
    sensor.rawTemperatureC !== undefined
      ? `Rohwert ${degrees.format(sensor.rawTemperatureC)} °C · Offset ${signedDegrees.format(localOffset)} °C`
      : `Temperatur-Offset ${signedDegrees.format(localOffset)} °C`;

  return (
    <div className="flex items-center gap-1.5" title={title}>
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-sa-line bg-white">
        <button
          type="button"
          onClick={() => step(-0.1)}
          aria-label="Temperatur-Offset verringern"
          className="grid size-6 place-items-center text-sa-muted transition-colors hover:bg-sa-bg hover:text-sa-ink"
        >
          <Minus className="size-3" />
        </button>
        <span className="min-w-[46px] border-x border-sa-line px-1.5 text-center font-mono text-[11px] font-semibold text-sa-brand tabular-nums">
          {signedDegrees.format(localOffset)}°
        </span>
        <button
          type="button"
          onClick={() => step(0.1)}
          aria-label="Temperatur-Offset erhöhen"
          className="grid size-6 place-items-center text-sa-muted transition-colors hover:bg-sa-bg hover:text-sa-ink"
        >
          <Plus className="size-3" />
        </button>
      </div>
      {status === "saved" && <Check className="size-3.5 text-[#2f6634]" aria-label="Gespeichert" />}
    </div>
  );
}

function shortUrlPath(url: string) {
  try {
    const u = new URL(url);
    const key = u.pathname.replace(/^\/sensors\//, "");
    return `/sensors/${key.slice(0, 6)}…${key.slice(-3)}`;
  } catch {
    return url.slice(0, 24);
  }
}

/** Instrumenten-Kachel: kompakt, visuell, ohne Text-Ballast. */
export function SensorCard({ sensor, units, now }: { sensor: Sensor; units: UnitRow[] | undefined; now: number }) {
  const remove = useMutation(api.sensors.remove);
  const assign = useMutation(api.sensors.assign);
  const sendTestMutation = useMutation(api.sensors.sendTestReading);
  const thresholds = useWorkflowThresholds();
  const [showReadings, setShowReadings] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);

  const { request, busy: refreshing } = useRequestReading();
  const health = sensorHealth(sensor, now, thresholds);

  const tempBand = health.temperature !== undefined ? temperatureBand(health.temperature, thresholds) : undefined;
  const humDrops = health.humidity !== undefined ? humidityDrops(health.humidity, thresholds) : 0;

  const isBad = !health.sending || health.wifi === "off" || tempBand === "cold-alert" || tempBand === "hot" || humDrops === 3;
  const isWarn = !isBad && (health.wifi === "weak" || tempBand === "cold" || humDrops === 2);

  const dotClass = isBad
    ? "bg-sa-red shadow-[0_0_0_3px_var(--color-sa-red-soft)]"
    : isWarn
      ? "bg-sa-amber shadow-[0_0_0_3px_var(--color-sa-amber-soft)]"
      : "bg-[#5a9c49] shadow-[0_0_0_3px_var(--color-sa-green-soft)]";

  const wifiLabel = !health.sending
    ? "Offline"
    : health.wifi === "good"
      ? "Stabil"
      : health.wifi === "weak"
        ? "Schwach"
        : health.wifi === "off"
          ? "Ausfall"
          : "Unbekannt";

  const wifiSub = !health.sending
    ? "Kein Signal"
    : health.rssi !== undefined
      ? `${health.rssi} dBm`
      : sensor.latest?.internetOk === false
        ? "Fehltest"
        : health.wifi === "good"
          ? "Verbunden"
          : "–";

  const humSub = humDrops === 3 ? "Schimmelgefahr" : humDrops === 2 ? "Erhöht" : humDrops === 1 ? "Optimal" : "–";

  const copyUrl = async () => {
    if (!sensor.ingestUrl) return;
    await navigator.clipboard.writeText(sensor.ingestUrl);
    setCopied(true);
    toast.success("Empfangs-URL kopiert");
    setTimeout(() => setCopied(false), 1600);
  };

  const sendTest = async () => {
    setSending(true);
    try {
      if (sensor.ingestUrl) {
        try {
          const res = await fetch(sensor.ingestUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              internetOk: true,
              temperatureC: 21.4,
              humidityPct: 52,
              rssi: -58,
              test: true,
            }),
          });
          if (res.ok) {
            const body = (await res.json()) as { ok: boolean; error?: string };
            if (body.ok) {
              toast.success("Testmessung angekommen");
              return;
            }
          }
        } catch {
          // Fallback auf direkte Convex-Mutation, wenn HTTP-Route im lokalen Netz/CORS blockiert.
        }
      }
      await sendTestMutation({ sensorId: sensor._id });
      toast.success("Testmessung angekommen");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Testmessung fehlgeschlagen");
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
    if (!window.confirm(`„${sensor.name}“ und alle Messungen löschen?`)) return;
    await remove({ sensorId: sensor._id });
    toast.success(`${sensor.name} gelöscht`);
  };

  return (
    <Card className="overflow-hidden">
      <div className="grid gap-4 p-4">
        {/* Header: Status-Dot, Gerätename, Apartment-Dropdown oben */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span className={cn("size-2.5 shrink-0 rounded-full", dotClass)} aria-hidden="true" />
          <h2 className="mr-auto text-[15px] font-semibold tracking-[-0.01em]">{sensor.name}</h2>

          <div className="flex items-center gap-1.5">
            <UnitSelect
              units={units}
              value={sensor.unitExternalId}
              onChange={changeUnit}
              className="max-w-[220px] py-1 pl-3 pr-7 text-[12px]"
            />
            {sensor.unit && (
              <Link
                to="/apartments/$apartmentId"
                params={{ apartmentId: sensor.unit.externalId }}
                search={{ from: "apartments" }}
                title="Apartment öffnen"
                className="grid size-7 place-items-center rounded-full text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-ink"
              >
                <ExternalLink className="size-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={confirmRemove}
              title="Gerät löschen"
              className="grid size-7 place-items-center rounded-full text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-red"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        </div>

        {/* 3 Instrumenten-Kacheln: Temperatur (+ Offset-Stepper), WLAN, Feuchte */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="flex flex-col justify-between gap-2 rounded-xl bg-sa-bg/85 p-3">
            <span className="font-mono text-[10px] tracking-[0.06em] text-sa-muted uppercase">Temperatur</span>
            <div
              className={cn(
                "text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
                (tempBand === "cold-alert" || tempBand === "hot") && "text-sa-red",
                tempBand === "cold" && "text-blue-700",
                !tempBand && "text-sa-muted",
              )}
            >
              {health.temperature === undefined ? "–" : `${degrees.format(health.temperature)} °C`}
            </div>
            <OffsetStepper sensor={sensor} />
          </div>

          <div className="flex flex-col justify-between gap-2 rounded-xl bg-sa-bg/85 p-3">
            <span className="font-mono text-[10px] tracking-[0.06em] text-sa-muted uppercase">WLAN</span>
            <div
              className={cn(
                "text-[17px] font-semibold leading-none tracking-[-0.01em]",
                health.sending && health.wifi === "good" && "text-[#2f6634]",
                health.sending && health.wifi === "weak" && "text-[#9c7106]",
                (!health.sending || health.wifi === "off") && "text-sa-red",
                health.sending && health.wifi === "unknown" && "text-sa-muted",
              )}
            >
              {wifiLabel}
            </div>
            <span className="font-mono text-[11px] text-sa-muted tabular-nums">{wifiSub}</span>
          </div>

          <div className="flex flex-col justify-between gap-2 rounded-xl bg-sa-bg/85 p-3">
            <span className="font-mono text-[10px] tracking-[0.06em] text-sa-muted uppercase">Feuchtigkeit</span>
            <div
              className={cn(
                "text-[20px] font-semibold leading-none tracking-[-0.02em] tabular-nums",
                humDrops === 3 && "text-sa-red",
                humDrops === 2 && "text-[#9c7106]",
                humDrops === 0 && "text-sa-muted",
              )}
            >
              {health.humidity === undefined ? "–" : `${Math.round(health.humidity)} %`}
            </div>
            <span className={cn("text-[11px]", humDrops === 3 ? "font-medium text-sa-red" : "text-sa-muted")}>{humSub}</span>
          </div>
        </div>

        {/* Footer: Empfangs-URL zum Kopieren + Test + Messungen */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-sa-line/80 pt-3">
          {sensor.ingestUrl ? (
            <button
              type="button"
              onClick={copyUrl}
              title={`POST-URL kopieren: ${sensor.ingestUrl}`}
              className="inline-flex max-w-[230px] items-center gap-1.5 rounded-lg bg-sa-bg px-2.5 py-1.5 font-mono text-[11.5px] text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-ink"
            >
              <Link2 className="size-3.5 shrink-0" />
              <span className="truncate">{shortUrlPath(sensor.ingestUrl)}</span>
              {copied ? <Check className="size-3.5 shrink-0 text-[#2f6634]" /> : <Copy className="size-3 shrink-0 opacity-70" />}
            </button>
          ) : sensor.hardwareId && import.meta.env.DEV ? (
            <Button variant="ghost" className="py-1 text-[12px]" disabled={refreshing} onClick={() => void request(sensor.hardwareId!)}>
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              Jetzt abrufen
            </Button>
          ) : (
            <span className="font-mono text-[11px] text-sa-muted">Hardware-Sensor</span>
          )}

          <div className="flex items-center gap-1.5">
            <Button variant="ghost" className="py-1 text-[12px]" onClick={sendTest} disabled={sending}>
              {sending ? "Sende …" : "Test"}
            </Button>
            <Button variant="ghost" className="py-1 text-[12px]" onClick={() => setShowReadings((v) => !v)}>
              {showReadings ? "Messungen ▴" : "Messungen"}
            </Button>
          </div>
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
