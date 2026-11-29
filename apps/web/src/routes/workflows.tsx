import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { Id } from "@my-better-t-app/backend/convex/_generated/dataModel";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { Bell, Flame, Plus, RotateCcw, Save, Trash2, Wifi } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { useApartments } from "@/domain/store";
import { healthNeedsAttention } from "@/features/devices/sensor-health";
import { useWorkflowThresholds } from "@/features/workflows/thresholds";
import { PageHeader } from "@/ui/page";
import { Button, Card, MonoLabel } from "@/ui/primitives";

export const Route = createFileRoute("/workflows")({
  component: WorkflowsPage,
});

type TabKey = "wlan" | "heating" | "rules";

interface EscalationStep {
  id: string;
  label: string;
  trigger: string;
  afterMinutes: number;
  timing: "after_event" | "before_checkin";
  fromTeam: string;
  toTeam: string;
  active: boolean;
}

const METRIC_LABELS = {
  offline_minutes: { label: "Gerät offline länger als", unit: "Min." },
  wifi_down_minutes: { label: "WLAN ausgefallen länger als", unit: "Min." },
  temperature_below: { label: "Temperatur unter", unit: "°C" },
  temperature_above: { label: "Temperatur über", unit: "°C" },
  humidity_above: { label: "Luftfeuchte über", unit: "%" },
} as const;

const ACTION_LABELS = {
  reminder: "Reminder senden",
  create_ticket: "Ticket anlegen",
  escalate: "Priorität hochstufen",
} as const;

const TARGET_TEAMS = [
  "Property Management Berlin",
  "Property Management Wien",
  "Guest Communication",
  "PM-Leitung",
  "Reinigungskraft",
] as const;

function NumberField({
  label,
  hint,
  value,
  unit,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  unit: string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-4 rounded-xl bg-sa-bg/80 px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-sa-ink">{label}</div>
        {hint && <div className="text-[11.5px] text-sa-muted">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <input
          type="number"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const parsed = Number(e.target.value);
            if (!Number.isNaN(parsed)) onChange(parsed);
          }}
          className="w-20 rounded-lg border border-sa-line bg-white px-2.5 py-1 text-right font-mono text-[13px] font-medium tabular-nums outline-none focus:border-sa-brand"
        />
        <span className="w-10 text-[12px] text-sa-muted">{unit}</span>
      </div>
    </label>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-sa-brand" : "bg-sa-grey",
      )}
    >
      <span
        className={cn(
          "inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-[3px]",
        )}
      />
    </button>
  );
}

function EscalationList({
  steps,
  onChange,
}: {
  steps: EscalationStep[];
  onChange: (next: EscalationStep[]) => void;
}) {
  const update = (id: string, patch: Partial<EscalationStep>) =>
    onChange(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <div className="grid gap-2.5">
      {steps.map((step) => (
        <div
          key={step.id}
          className={cn(
            "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sa-line px-4 py-3 transition-opacity",
            step.active ? "bg-white" : "bg-sa-bg/50 opacity-60",
          )}
        >
          <div className="min-w-[220px] flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[13.5px] font-semibold">{step.label}</span>
              <span className="rounded-full bg-sa-chip px-2 py-0.5 text-[11px] text-sa-muted">
                {step.fromTeam} → {step.toTeam}
              </span>
            </div>
            <p className="mt-0.5 text-[12px] text-sa-muted">{step.trigger}</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="text-[11.5px] text-sa-muted">
                {step.timing === "before_checkin" ? "Spätestens" : "Nach"}
              </span>
              <input
                type="number"
                min={1}
                max={1440}
                value={step.afterMinutes}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (!Number.isNaN(n) && n >= 0) update(step.id, { afterMinutes: n });
                }}
                className="w-16 rounded-lg border border-sa-line bg-sa-bg px-2 py-1 text-right font-mono text-[12.5px] font-medium outline-none focus:border-sa-brand"
              />
              <span className="text-[11.5px] text-sa-muted">
                {step.timing === "before_checkin" ? "Min. vor Check-in" : "Min."}
              </span>
            </div>
            <Toggle checked={step.active} onChange={(v) => update(step.id, { active: v })} label={step.label} />
          </div>
        </div>
      ))}
    </div>
  );
}

function WlanWorkflowEditor({
  initial,
}: {
  initial: {
    active: boolean;
    thresholds: Record<string, number>;
    options: Record<string, string | boolean | number>;
    escalations: EscalationStep[];
  };
}) {
  const saveConfig = useMutation(api.workflows.saveConfig);
  const resetConfig = useMutation(api.workflows.resetConfig);
  const [active, setActive] = useState(initial.active);
  const [t, setT] = useState(initial.thresholds);
  const [o, setO] = useState(initial.options);
  const [escalations, setEscalations] = useState(initial.escalations);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActive(initial.active);
    setT(initial.thresholds);
    setO(initial.options);
    setEscalations(initial.escalations);
  }, [initial]);

  const setNum = (key: string, val: number) => setT((prev) => ({ ...prev, [key]: val }));
  const setOpt = (key: string, val: string | boolean | number) => setO((prev) => ({ ...prev, [key]: val }));

  const save = async () => {
    setSaving(true);
    try {
      await saveConfig({ key: "wlan", active, thresholds: t, options: o, escalations });
      toast.success("WLAN-Workflow gespeichert – Richtwerte sind sofort aktiv");
    } catch {
      toast.error("Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    await resetConfig({ key: "wlan" });
    toast.success("WLAN-Workflow auf Standard zurückgesetzt");
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Toggle checked={active} onChange={setActive} label="WLAN-Workflow aktiv" />
          <span className="text-[13.5px] font-medium">
            {active ? "WLAN-Störungs-Workflow aktiv" : "WLAN-Workflow pausiert"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={reset}>
            <RotateCcw className="size-3.5" /> Standard
          </Button>
          <Button onClick={save} disabled={saving}>
            <Save className="size-3.5" /> {saving ? "Speichert …" : "Änderungen speichern"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="grid gap-3 p-5">
          <MonoLabel>01 · Störung erkennen (Sensor & Heartbeat)</MonoLabel>
          <NumberField
            label="Messintervall ESP"
            hint="Standard laut WLAN-Workflow: alle 3 Minuten"
            value={t.measurementIntervalMin ?? 3}
            unit="Min."
            min={1}
            max={60}
            onChange={(v) => setNum("measurementIntervalMin", v)}
          />
          <NumberField
            label="Auffällige Tests in Folge"
            hint="Ab dieser Anzahl wird eine Störung ausgelöst"
            value={t.consecutiveFailures ?? 3}
            unit="Tests"
            min={1}
            max={10}
            onChange={(v) => setNum("consecutiveFailures", v)}
          />
          <NumberField
            label="Heartbeat-Timeout (Live)"
            hint="Ohne Bericht → Status „Sensor offline“"
            value={t.heartbeatTimeoutMin ?? 9}
            unit="Min."
            min={3}
            max={120}
            onChange={(v) => setNum("heartbeatTimeoutMin", v)}
          />
          <NumberField
            label="Schwaches WLAN-Signal ab (Live)"
            hint="RSSI-Grenze für gelbe Warnung auf Geräten"
            value={t.weakRssiDbm ?? -70}
            unit="dBm"
            min={-95}
            max={-40}
            onChange={(v) => setNum("weakRssiDbm", v)}
          />
        </Card>

        <Card className="grid gap-3 p-5">
          <MonoLabel>02 · Dringlichkeit & Gast-Kommunikation</MonoLabel>
          <NumberField
            label="Anreise dringend (→ P2 · 2 Std.)"
            hint="Wenn Check-in unmittelbar bevorsteht"
            value={t.arrivalUrgentHours ?? 2}
            unit="Std."
            min={1}
            max={12}
            onChange={(v) => setNum("arrivalUrgentHours", v)}
          />
          <NumberField
            label="Anreise bald (→ P3 · gleicher Tag)"
            hint="Wohnung leer, aber Check-in steht an"
            value={t.arrivalSoonHours ?? 24}
            unit="Std."
            min={2}
            max={72}
            onChange={(v) => setNum("arrivalSoonHours", v)}
          />
          <NumberField
            label="Geschäftsaufenthalt ab (→ P2)"
            hint="Remote-Worker / längere Business-Buchung"
            value={t.businessStayMinNights ?? 3}
            unit="Nächte"
            min={1}
            max={30}
            onChange={(v) => setNum("businessStayMinNights", v)}
          />
          <NumberField
            label="Leerstand-Beobachtung vor P4"
            hint="Ohne Gast erst beobachten, dann P4-Ticket"
            value={t.observationHours ?? 3}
            unit="Std."
            min={1}
            max={24}
            onChange={(v) => setNum("observationHours", v)}
          />
          <div className="flex items-center justify-between rounded-xl bg-sa-bg/80 px-3.5 py-2.5">
            <div>
              <div className="text-[13.5px] font-medium">Nachtruhe für Gast-Push (02:00–06:00)</div>
              <div className="text-[11.5px] text-sa-muted">Bei aktivem Aufenthalt Push auf 06:00 verzögern</div>
            </div>
            <Toggle
              checked={Boolean(o.quietHoursEnabled ?? true)}
              onChange={(v) => setOpt("quietHoursEnabled", v)}
              label="Nachtruhe aktiv"
            />
          </div>
        </Card>
      </div>

      <Card className="grid gap-3 p-5">
        <div className="flex items-center justify-between">
          <MonoLabel>03 · Eskalationen & Abschluss</MonoLabel>
          <div className="flex items-center gap-4 text-[12.5px] text-sa-muted">
            <label className="flex items-center gap-2">
              Kontrolltests zum Schließen:
              <input
                type="number"
                min={1}
                max={10}
                value={t.controlTestsRequired ?? 3}
                onChange={(e) => setNum("controlTestsRequired", Number(e.target.value) || 3)}
                className="w-14 rounded-lg border border-sa-line bg-sa-bg px-2 py-0.5 text-right font-mono text-[12.5px] text-sa-ink"
              />
            </label>
          </div>
        </div>
        <EscalationList steps={escalations} onChange={setEscalations} />
      </Card>
    </div>
  );
}

function HeatingWorkflowEditor({
  initial,
}: {
  initial: {
    active: boolean;
    thresholds: Record<string, number>;
    options: Record<string, string | boolean | number>;
    escalations: EscalationStep[];
  };
}) {
  const saveConfig = useMutation(api.workflows.saveConfig);
  const resetConfig = useMutation(api.workflows.resetConfig);
  const [active, setActive] = useState(initial.active);
  const [t, setT] = useState(initial.thresholds);
  const [o, setO] = useState(initial.options);
  const [escalations, setEscalations] = useState(initial.escalations);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setActive(initial.active);
    setT(initial.thresholds);
    setO(initial.options);
    setEscalations(initial.escalations);
  }, [initial]);

  const setNum = (key: string, val: number) => setT((prev) => ({ ...prev, [key]: val }));
  const setOpt = (key: string, val: string | boolean | number) => setO((prev) => ({ ...prev, [key]: val }));

  const save = async () => {
    setSaving(true);
    try {
      await saveConfig({ key: "heating", active, thresholds: t, options: o, escalations });
      toast.success("Heizungs-Workflow & Richtwerte gespeichert – sofort live aktiv");
    } catch {
      toast.error("Speichern fehlgeschlagen");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    await resetConfig({ key: "heating" });
    toast.success("Heizungs-Workflow auf Standard zurückgesetzt");
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Toggle checked={active} onChange={setActive} label="Heizungs-Workflow aktiv" />
          <span className="text-[13.5px] font-medium">
            {active ? "Heizung-Workflow & Raumklima-Richtwerte aktiv" : "Heizungs-Workflow pausiert"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={reset}>
            <RotateCcw className="size-3.5" /> Standard
          </Button>
          <Button onClick={save} disabled={saving}>
            <Save className="size-3.5" /> {saving ? "Speichert …" : "Änderungen speichern"}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="grid gap-3 p-5">
          <MonoLabel>01 · Temperatur-Richtwerte (wirken sofort live)</MonoLabel>
          <NumberField
            label="Untergrenze im Aufenthalt (Kalt)"
            hint="Darunter wird Temperatur blau markiert & Heizung geprüft"
            value={t.minTempStayC ?? 18}
            unit="°C"
            min={10}
            max={24}
            step={0.5}
            onChange={(v) => setNum("minTempStayC", v)}
          />
          <NumberField
            label="Kritischer Kälte-Alarm"
            hint="Darunter roter Alarm auf Übersicht & Geräten"
            value={t.coldAlertTempC ?? 15}
            unit="°C"
            min={5}
            max={20}
            step={0.5}
            onChange={(v) => setNum("coldAlertTempC", v)}
          />
          <NumberField
            label="Obergrenze (Zu warm)"
            hint="Darüber rote Warnung auf Geräten"
            value={t.hotAlertTempC ?? 25}
            unit="°C"
            min={22}
            max={35}
            step={0.5}
            onChange={(v) => setNum("hotAlertTempC", v)}
          />
          <NumberField
            label="Unterschreitung mindestens"
            hint="Start 1: Sensoralarm im Aufenthalt nach X Min."
            value={t.minTempDurationMin ?? 30}
            unit="Min."
            min={5}
            max={240}
            onChange={(v) => setNum("minTempDurationMin", v)}
          />
        </Card>

        <Card className="grid gap-3 p-5">
          <MonoLabel>02 · Vor Check-in & Luftfeuchtigkeit</MonoLabel>
          <NumberField
            label="Check-in Vorlaufzeit (Start 2)"
            hint="Ab X Std. vor Anreise auf Zielwert prüfen"
            value={t.preCheckInWindowHours ?? 6}
            unit="Std."
            min={1}
            max={24}
            onChange={(v) => setNum("preCheckInWindowHours", v)}
          />
          <NumberField
            label="Zieltemperatur vor Check-in"
            hint="Gewünschter Zielwert vor Gästeanreise"
            value={t.targetTempCheckInC ?? 20}
            unit="°C"
            min={16}
            max={24}
            step={0.5}
            onChange={(v) => setNum("targetTempCheckInC", v)}
          />
          <NumberField
            label="Luftfeuchte erhöht ab (Live)"
            hint="Gelbe Markierung auf Geräten"
            value={t.humidityWarnPct ?? 60}
            unit="%"
            min={40}
            max={85}
            onChange={(v) => setNum("humidityWarnPct", v)}
          />
          <NumberField
            label="Schimmelgefahr-Alarm ab (Live)"
            hint="Roter Alarm auf Übersicht & Geräten"
            value={t.humidityAlertPct ?? 70}
            unit="%"
            min={50}
            max={95}
            onChange={(v) => setNum("humidityAlertPct", v)}
          />
          <div className="flex items-center justify-between rounded-xl bg-sa-bg/80 px-3.5 py-2.5">
            <div>
              <div className="text-[13.5px] font-medium">Gastmeldung startet sofort (Start 3)</div>
              <div className="text-[11.5px] text-sa-muted">Unabhängig von Sensorwert und Wartezeit</div>
            </div>
            <Toggle
              checked={Boolean(o.guestReportImmediate ?? true)}
              onChange={(v) => setOpt("guestReportImmediate", v)}
              label="Gastmeldung sofort"
            />
          </div>
        </Card>
      </div>

      <Card className="grid gap-3 p-5">
        <MonoLabel>03 · Wann wird eskaliert? (5 Stufen aus dem Heating-Workflow)</MonoLabel>
        <EscalationList steps={escalations} onChange={setEscalations} />
      </Card>
    </div>
  );
}

function CustomRulesTab() {
  const rules = useQuery(api.workflows.listRules);
  const createRule = useMutation(api.workflows.createRule);
  const toggleRule = useMutation(api.workflows.toggleRule);
  const removeRule = useMutation(api.workflows.removeRule);

  const [name, setName] = useState("");
  const [metric, setMetric] = useState<keyof typeof METRIC_LABELS>("offline_minutes");
  const [threshold, setThreshold] = useState(30);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [scope, setScope] = useState("all");
  const [action, setAction] = useState<keyof typeof ACTION_LABELS>("reminder");
  const [targetTeam, setTargetTeam] = useState<string>(TARGET_TEAMS[0]);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createRule({
        name,
        metric,
        threshold,
        durationMinutes,
        scope,
        action,
        targetTeam,
      });
      setName("");
      toast.success("Regel angelegt");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Regel konnte nicht angelegt werden");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (ruleId: Id<"alertRules">) => {
    await removeRule({ ruleId });
    toast.success("Regel gelöscht");
  };

  return (
    <div className="grid gap-5">
      <Card className="p-5">
        <MonoLabel className="mb-3 block">Neue Wenn-Dann-Regel anlegen</MonoLabel>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid gap-3 md:grid-cols-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name, z. B. Reminder wenn Sensor > 30 Min. aus"
              className="rounded-xl border border-sa-line bg-sa-bg px-3.5 py-2 text-[13.5px] outline-none focus:border-sa-brand"
            />
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="rounded-xl border border-sa-line bg-sa-bg px-3.5 py-2 text-[13.5px] outline-none focus:border-sa-brand"
            >
              <option value="all">Geltungsbereich: Alle Apartments</option>
              <option value="Berlin">Nur Berlin</option>
              <option value="Wien">Nur Wien</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
            <span className="font-medium text-sa-muted">WENN</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as keyof typeof METRIC_LABELS)}
              className="rounded-xl border border-sa-line bg-sa-bg px-3 py-1.5 text-[13px] outline-none focus:border-sa-brand"
            >
              {Object.entries(METRIC_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-20 rounded-xl border border-sa-line bg-sa-bg px-2.5 py-1.5 text-right font-mono text-[13px] outline-none focus:border-sa-brand"
            />
            <span className="text-sa-muted">{METRIC_LABELS[metric].unit}</span>

            {!metric.endsWith("_minutes") && (
              <>
                <span className="text-sa-muted">für</span>
                <input
                  type="number"
                  min={0}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-16 rounded-xl border border-sa-line bg-sa-bg px-2 py-1.5 text-right font-mono text-[13px] outline-none focus:border-sa-brand"
                />
                <span className="text-sa-muted">Min.</span>
              </>
            )}

            <span className="font-medium text-sa-muted">DANN</span>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as keyof typeof ACTION_LABELS)}
              className="rounded-xl border border-sa-line bg-sa-bg px-3 py-1.5 text-[13px] outline-none focus:border-sa-brand"
            >
              {Object.entries(ACTION_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <span className="text-sa-muted">an</span>
            <select
              value={targetTeam}
              onChange={(e) => setTargetTeam(e.target.value)}
              className="rounded-xl border border-sa-line bg-sa-bg px-3 py-1.5 text-[13px] outline-none focus:border-sa-brand"
            >
              {TARGET_TEAMS.map((team) => (
                <option key={team} value={team}>
                  {team}
                </option>
              ))}
            </select>

            <Button type="submit" disabled={busy || !name.trim()} className="ml-auto">
              <Plus className="size-3.5" /> Regel hinzufügen
            </Button>
          </div>
        </form>
      </Card>

      {rules === undefined ? (
        <LiveLoader />
      ) : rules.length === 0 ? (
        <Card className="p-6 text-center text-[13.5px] text-sa-muted">
          Noch keine eigenen Reminder-Regeln angelegt. Lege oben z. B. eine Regel an, wenn ein Gerät länger als 30 Min. aus ist.
        </Card>
      ) : (
        <div className="grid gap-2.5">
          {rules.map((r) => (
            <Card
              key={r._id}
              className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition-opacity", !r.active && "opacity-60")}
            >
              <div className="min-w-[240px]">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-semibold">{r.name}</span>
                  <span className="rounded-full bg-sa-chip px-2 py-0.5 text-[11px] text-sa-muted">
                    {r.scope === "all" ? "Alle Apartments" : r.scope}
                  </span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-sa-muted">
                  Wenn <span className="font-medium text-sa-ink">{METRIC_LABELS[r.metric].label} {r.threshold} {METRIC_LABELS[r.metric].unit}</span>
                  {!r.metric.endsWith("_minutes") && r.durationMinutes > 0 ? ` (für ${r.durationMinutes} Min.)` : ""} →{" "}
                  <span className="font-medium text-sa-brand">{ACTION_LABELS[r.action]}</span> an {r.targetTeam}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Toggle
                  checked={r.active}
                  onChange={(active) => void toggleRule({ ruleId: r._id, active })}
                  label={r.name}
                />
                <button
                  type="button"
                  onClick={() => void handleRemove(r._id)}
                  title="Regel löschen"
                  className="grid size-7 place-items-center rounded-full text-sa-muted hover:bg-sa-chip hover:text-sa-red"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function WorkflowsPage() {
  const configs = useQuery(api.workflows.getConfigs);
  const apartments = useApartments();
  const thresholds = useWorkflowThresholds();
  const [tab, setTab] = useState<TabKey>("wlan");

  const flaggedApartments = apartments.filter(
    (a) =>
      a.condition.tone === "bad" ||
      a.condition.tone === "warn" ||
      a.healthRows.some((r) => healthNeedsAttention(r.health, thresholds)),
  ).length;

  return (
    <>
      <PageHeader
        live
        title="Workflows & Richtwerte"
        subtitle="Trigger, gute Richtwerte und Eskalationsstufen für WLAN, Heizung und eigene Reminder festlegen."
        controls={
          <div className="rounded-full bg-sa-chip px-3 py-1 text-[12px] text-sa-ink">
            Live-Auswirkung:{" "}
            <strong className="font-semibold">
              {flaggedApartments} / {apartments.length}
            </strong>{" "}
            Apartments auffällig
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5">
        {[
          { key: "wlan" as const, label: "WLAN-Störung", icon: Wifi },
          { key: "heating" as const, label: "Heizung & Richtwerte", icon: Flame },
          { key: "rules" as const, label: "Eigene Regeln & Reminder", icon: Bell },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-medium transition-colors",
              tab === key ? "bg-sa-brand text-white" : "bg-white text-sa-muted hover:text-sa-ink",
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </button>
        ))}
      </div>

      {configs === undefined ? (
        <LiveLoader />
      ) : tab === "wlan" ? (
        <WlanWorkflowEditor initial={configs.wlan} />
      ) : tab === "heating" ? (
        <HeatingWorkflowEditor initial={configs.heating} />
      ) : (
        <CustomRulesTab />
      )}
    </>
  );
}
