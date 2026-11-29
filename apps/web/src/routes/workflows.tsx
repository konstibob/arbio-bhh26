import { api } from "@my-better-t-app/backend/convex/_generated/api";
import type { Id } from "@my-better-t-app/backend/convex/_generated/dataModel";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { LiveLoader } from "@/components/loader";
import { formatTemp } from "@/domain/format";
import type { Language } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import { ZoneRangeSlider } from "@/features/workflows/range-slider";
import { Button } from "@/ui/primitives";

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

const METRIC_LABELS: Record<Language, Record<"offline_minutes" | "wifi_down_minutes" | "temperature_below" | "temperature_above" | "humidity_above", { label: string; unit: string }>> = {
  de: {
    offline_minutes: { label: "Gerät offline länger als", unit: "Min." },
    wifi_down_minutes: { label: "WLAN ausgefallen länger als", unit: "Min." },
    temperature_below: { label: "Temperatur unter", unit: "°C" },
    temperature_above: { label: "Temperatur über", unit: "°C" },
    humidity_above: { label: "Luftfeuchtigkeit über", unit: "%" },
  },
  en: {
    offline_minutes: { label: "Device offline longer than", unit: "min" },
    wifi_down_minutes: { label: "Wi-Fi down longer than", unit: "min" },
    temperature_below: { label: "Temperature below", unit: "°C" },
    temperature_above: { label: "Temperature above", unit: "°C" },
    humidity_above: { label: "Humidity above", unit: "%" },
  },
};

const ACTION_LABELS: Record<Language, Record<"reminder" | "create_ticket" | "escalate", string>> = {
  de: {
    reminder: "Reminder senden",
    create_ticket: "Ticket anlegen",
    escalate: "Priorität hochstufen",
  },
  en: {
    reminder: "Send reminder",
    create_ticket: "Create ticket",
    escalate: "Escalate priority",
  },
};

const TARGET_TEAMS = [
  "Property Management Berlin",
  "Property Management Wien",
  "Guest Communication",
  "PM-Leitung",
  "Reinigungskraft",
] as const;

const TEAM_NAME_EN: Record<string, string> = {
  "Property Management Berlin": "Property Management Berlin",
  "Property Management Wien": "Property Management Vienna",
  "Property Management": "Property Management",
  "Guest Communication": "Guest Communication",
  "PM-Leitung": "PM Lead",
  "PM-Leitung DE": "PM Lead DE",
  "PM-Leitung AT": "PM Lead AT",
  Reinigungskraft: "Housekeeping",
  Reinigung: "Housekeeping",
  Technik: "Technician",
  "Lokales PM": "Local PM",
  "Lokales PM / Leitung": "Local PM / Lead",
  "Heizungs-Fachpartner": "HVAC Specialist",
};

function displayTeam(team: string, lang: Language) {
  if (lang !== "en") return team;
  if (TEAM_NAME_EN[team]) return TEAM_NAME_EN[team];
  return team
    .replaceAll("Property Management Wien", "Property Management Vienna")
    .replaceAll("PM-Leitung", "PM Lead")
    .replaceAll("Reinigungskraft", "Housekeeping")
    .replaceAll("Reinigung", "Housekeeping")
    .replaceAll("Lokales PM", "Local PM")
    .replaceAll("Leitung", "Lead")
    .replaceAll("Technik", "Technician");
}

const PLAIN_ESCALATION_LABELS: Record<Language, Record<string, { title: string; hint: string }>> = {
  de: {
    "wlan-handover": { title: "Keine Übernahme", hint: "Lokales PM reagiert nicht" },
    "wlan-p2-sla": { title: "Gast noch ohne WLAN", hint: "Bei aktivem Aufenthalt oder Anreise" },
    "wlan-empty-escalate": { title: "Leerstand offline", hint: "Nach Beobachtungszeit ohne Gast" },
    "heat-01-unclaimed": { title: "Auftrag nicht übernommen", hint: "Reinigung reagiert nicht → Übergabe an PM" },
    "heat-02-no-finding": { title: "Erstprüfung ohne Befund", hint: "Ursache unklar → direkt an Property Management" },
    "heat-03-no-appointment": { title: "Kein Termin vom Fachpartner", hint: "Fachfirma ohne Zusage → PM fasst nach" },
    "heat-04-fix-insufficient": { title: "Temperatur steigt nicht", hint: "Maßnahme reicht nicht → erneute Prüfung" },
    "heat-05-checkin-risk": { title: "Anreise gefährdet", hint: "Zieltemperatur vor Check-in nicht erreichbar" },
  },
  en: {
    "wlan-handover": { title: "No handover accepted", hint: "Local PM does not respond" },
    "wlan-p2-sla": { title: "Guest still without Wi-Fi", hint: "During active stay or arrival" },
    "wlan-empty-escalate": { title: "Vacant unit offline", hint: "After observation window without guest" },
    "heat-01-unclaimed": { title: "Task not accepted", hint: "Cleaning does not respond → handover to PM" },
    "heat-02-no-finding": { title: "Initial check inconclusive", hint: "Cause unclear → escalate to Property Management" },
    "heat-03-no-appointment": { title: "No contractor appointment", hint: "No confirmation from partner → PM follows up" },
    "heat-04-fix-insufficient": { title: "Temperature not rising", hint: "Fix insufficient → re-inspect" },
    "heat-05-checkin-risk": { title: "Check-in at risk", hint: "Target temperature unreachable before check-in" },
  },
};

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-full transition-colors",
        checked ? "bg-sa-brand" : "bg-[#d4d4cf]",
      )}
    >
      <span
        className={cn(
          "inline-block size-[15px] rounded-full bg-white shadow-xs transition-transform",
          checked ? "translate-x-[18px]" : "translate-x-[2.5px]",
        )}
      />
    </button>
  );
}

/** Ruhiges 2-Spalten-Band: links Titel & Zweck, rechts reine weiße Karte ohne Deko. */
function SettingBand({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="grid items-start gap-4 border-b border-sa-line py-7 last:border-b-0 md:grid-cols-[240px_1fr] md:gap-8">
      <div className="pt-1">
        <h2 className="text-[14px] font-medium text-sa-ink">{title}</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-sa-muted">{description}</p>
      </div>
      <div className="rounded-2xl bg-sa-card px-5 py-1">
        <div className="divide-y divide-sa-line/80">{children}</div>
      </div>
    </section>
  );
}

function NumberRow({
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
    <label className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-[13.5px] text-sa-ink">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-sa-muted">{hint}</div>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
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
          className="w-[68px] rounded-lg border border-sa-line bg-white px-2.5 py-1.5 text-right font-mono text-[13px] text-sa-ink tabular-nums outline-none transition-colors focus:border-sa-brand"
        />
        <span className="w-11 text-[12px] text-sa-muted">{unit}</span>
      </div>
    </label>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3.5">
      <div className="min-w-0">
        <div className="text-[13.5px] text-sa-ink">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-sa-muted">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function EscalationRows({
  steps,
  onChange,
}: {
  steps: EscalationStep[];
  onChange: (next: EscalationStep[]) => void;
}) {
  const { lang, t } = useI18n();
  const update = (id: string, patch: Partial<EscalationStep>) =>
    onChange(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  return (
    <>
      {steps.map((step) => {
        const plain = PLAIN_ESCALATION_LABELS[lang][step.id];
        return (
          <div
            key={step.id}
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 py-3.5 transition-opacity",
              !step.active && "opacity-45",
            )}
          >
            <div className="min-w-[200px] flex-1">
              <div className="text-[13.5px] text-sa-ink">
                {plain?.title ?? step.label}{" "}
                <span className="text-sa-muted">→ {displayTeam(step.toTeam, lang)}</span>
              </div>
              <div className="mt-0.5 text-[12px] text-sa-muted">{plain?.hint ?? step.trigger}</div>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="flex items-center gap-1.5">
                {step.timing === "before_checkin" && (
                  <span className="text-[11.5px] text-sa-muted">{t("Spätestens", "At least")}</span>
                )}
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={step.afterMinutes}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (!Number.isNaN(n) && n >= 0) update(step.id, { afterMinutes: n });
                  }}
                  className="w-[60px] rounded-lg border border-sa-line bg-white px-2 py-1 text-right font-mono text-[12.5px] text-sa-ink tabular-nums outline-none focus:border-sa-brand"
                />
                <span className="text-[12px] text-sa-muted">
                  {step.timing === "before_checkin" ? t("Min. vor Check-in", "min before check-in") : t("Min.", "min")}
                </span>
              </div>
              <Toggle checked={step.active} onChange={(v) => update(step.id, { active: v })} label={step.label} />
            </div>
          </div>
        );
      })}
    </>
  );
}

function WorkflowsHeader({
  tab,
  onTabChange,
  onSave,
  onReset,
  saving,
}: {
  tab: TabKey;
  onTabChange: (t: TabKey) => void;
  onSave?: () => void;
  onReset?: () => void;
  saving?: boolean;
}) {
  const { t } = useI18n();
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-sa-line pb-0">
      <div>
        <h1 className="text-[30px] font-normal tracking-tight text-sa-ink">Workflows</h1>
        <nav className="mt-5 flex gap-6">
          {[
            { key: "wlan" as const, label: t("WLAN-Störung", "Wi-Fi outage") },
            { key: "heating" as const, label: t("Heizung", "Heating") },
            { key: "rules" as const, label: t("Eigene Reminder", "Custom reminders") },
          ].map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => onTabChange(key)}
              className={cn(
                "-mb-px border-b-2 pb-3 text-[13.5px] transition-colors",
                tab === key
                  ? "border-sa-brand font-medium text-sa-ink"
                  : "border-transparent text-sa-muted hover:text-sa-ink",
              )}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {onSave && onReset && (
        <div className="flex items-center gap-2 pb-3">
          <Button variant="ghost" onClick={onReset} className="px-3.5 py-1.5 text-[12.5px]">
            {t("Zurücksetzen", "Reset")}
          </Button>
          <Button onClick={onSave} disabled={saving} className="px-4 py-1.5 text-[12.5px]">
            {saving ? t("Speichert …", "Saving …") : t("Speichern", "Save")}
          </Button>
        </div>
      )}
    </header>
  );
}

function WlanWorkflowEditor({
  initial,
  tab,
  onTabChange,
}: {
  initial: {
    active: boolean;
    thresholds: Record<string, number>;
    options: Record<string, string | boolean | number>;
    escalations: EscalationStep[];
  };
  tab: TabKey;
  onTabChange: (t: TabKey) => void;
}) {
  const { t: tr } = useI18n();
  const saveConfig = useMutation(api.workflows.saveConfig);
  const resetConfig = useMutation(api.workflows.resetConfig);
  const [active, setActive] = useState(initial.active);
  const [t, setT] = useState(initial.thresholds);
  const [o, setO] = useState(initial.options);
  const [escalations, setEscalations] = useState(initial.escalations);
  const [showAdvanced, setShowAdvanced] = useState(false);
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
      toast.success(tr("WLAN-Workflow gespeichert", "Wi-Fi workflow saved"));
    } catch {
      toast.error(tr("Speichern fehlgeschlagen", "Failed to save"));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    await resetConfig({ key: "wlan" });
    toast.success(tr("Auf Standardwerte zurückgesetzt", "Reset to defaults"));
  };

  return (
    <>
      <WorkflowsHeader tab={tab} onTabChange={onTabChange} onSave={save} onReset={reset} saving={saving} />
      <div>
      <SettingBand
        title="Sensor"
        description={tr("Ab wann ein Ausfall oder schwaches Signal erkannt wird.", "When an outage or weak signal is detected.")}
      >
        <ToggleRow
          label={tr("WLAN-Workflow aktiv", "Wi-Fi workflow active")}
          hint={tr("Automatische Störungserkennung und Eskalation für alle Apartments", "Automatic outage detection and escalation for all apartments")}
          checked={active}
          onChange={setActive}
        />
        <NumberRow
          label={tr("Störung auslösen nach", "Trigger outage after")}
          hint={tr("Ohne Lebenszeichen vom Sensor", "Without a heartbeat from the sensor")}
          value={t.heartbeatTimeoutMin ?? 9}
          unit={tr("Min.", "min")}
          min={3}
          max={120}
          onChange={(v) => setNum("heartbeatTimeoutMin", v)}
        />
        <NumberRow
          label={tr("Schwaches WLAN warnen", "Warn on weak Wi-Fi")}
          hint={tr("Gelbe Markierung auf der Geräteseite", "Amber badge on the Devices page")}
          value={t.weakRssiDbm ?? -70}
          unit="dBm"
          min={-95}
          max={-40}
          onChange={(v) => setNum("weakRssiDbm", v)}
        />
      </SettingBand>

      <SettingBand
        title={tr("Gastkommunikation", "Guest communication")}
        description={tr("Wann Gäste informiert werden und wann Ruhe herrscht.", "When guests are notified and quiet hours apply.")}
      >
        <ToggleRow
          label={tr("Nachtruhe (02:00–06:00)", "Quiet hours (02:00–06:00)")}
          hint={tr("Nachrichten erst ab 06:00 versenden", "Hold messages until 06:00")}
          checked={Boolean(o.quietHoursEnabled ?? true)}
          onChange={(v) => setOpt("quietHoursEnabled", v)}
        />
        <NumberRow
          label={tr("Sofort dringend vor Check-in", "Urgent before check-in")}
          hint={tr("Wenn ein Gast bald anreist", "When a guest is arriving soon")}
          value={t.arrivalUrgentHours ?? 2}
          unit={tr("Std.", "hrs")}
          min={1}
          max={12}
          onChange={(v) => setNum("arrivalUrgentHours", v)}
        />
      </SettingBand>

      <SettingBand
        title={tr("Eskalation", "Escalation")}
        description={tr("Was passiert, wenn ein Vorfall liegen bleibt.", "What happens when an incident is not picked up.")}
      >
        <EscalationRows steps={escalations} onChange={setEscalations} />
      </SettingBand>

      <div className="pt-5">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[12.5px] text-sa-muted transition-colors hover:text-sa-ink"
        >
          <ChevronDown className={cn("size-3.5 transition-transform", showAdvanced && "rotate-180")} />
          {tr("Erweiterte Sensor- & Prioritätsdetails", "Advanced sensor & priority details")}
        </button>

        {showAdvanced && (
          <div className="mt-4">
            <SettingBand
              title={tr("Erweitert", "Advanced")}
              description={tr("Technische Detailwerte für Messintervall, Kontrolltests und Leerstand.", "Technical thresholds for polling interval, control tests, and vacancy.")}
            >
              <NumberRow
                label={tr("Messintervall ESP", "ESP polling interval")}
                hint={tr("Abstand zwischen zwei automatischen Verbindungstests", "Interval between automatic connectivity tests")}
                value={t.measurementIntervalMin ?? 3}
                unit={tr("Min.", "min")}
                min={1}
                max={60}
                onChange={(v) => setNum("measurementIntervalMin", v)}
              />
              <NumberRow
                label={tr("Fehlgeschlagene Tests bis Störung", "Failed tests before outage")}
                hint={tr("Anzahl auffälliger Messungen in Folge", "Consecutive failed readings required")}
                value={t.consecutiveFailures ?? 3}
                unit={tr("Tests", "tests")}
                min={1}
                max={10}
                onChange={(v) => setNum("consecutiveFailures", v)}
              />
              <NumberRow
                label={tr("Kontrolltests zum Schließen", "Control tests to close")}
                hint={tr("Stabile Messungen in Folge für automatische Entwarnung", "Consecutive stable readings required to clear")}
                value={t.controlTestsRequired ?? 3}
                unit={tr("Tests", "tests")}
                min={1}
                max={10}
                onChange={(v) => setNum("controlTestsRequired", v)}
              />
              <NumberRow
                label={tr("Anreise am selben Tag vorwarnen", "Same-day arrival pre-warning")}
                hint={tr("Wohnung leer, aber Check-in steht bevor", "Apartment vacant, but check-in is approaching")}
                value={t.arrivalSoonHours ?? 24}
                unit={tr("Std.", "hrs")}
                min={2}
                max={72}
                onChange={(v) => setNum("arrivalSoonHours", v)}
              />
              <NumberRow
                label={tr("Geschäftsaufenthalt ab", "Business stay threshold")}
                hint={tr("Remote-Worker erhalten höhere Priorität", "Remote workers receive higher priority")}
                value={t.businessStayMinNights ?? 3}
                unit={tr("Nächte", "nights")}
                min={1}
                max={30}
                onChange={(v) => setNum("businessStayMinNights", v)}
              />
              <NumberRow
                label={tr("Leerstand erst beobachten", "Vacancy observation window")}
                hint={tr("Wartezeit ohne Gast vor Ticket-Anlage", "Wait time without guest before creating a ticket")}
                value={t.observationHours ?? 3}
                unit={tr("Std.", "hrs")}
                min={1}
                max={24}
                onChange={(v) => setNum("observationHours", v)}
              />
            </SettingBand>
          </div>
        )}
      </div>
      </div>
    </>
  );
}

function HeatingWorkflowEditor({
  initial,
  tab,
  onTabChange,
}: {
  initial: {
    active: boolean;
    thresholds: Record<string, number>;
    options: Record<string, string | boolean | number>;
    escalations: EscalationStep[];
  };
  tab: TabKey;
  onTabChange: (t: TabKey) => void;
}) {
  const { lang, t: tr } = useI18n();
  const saveConfig = useMutation(api.workflows.saveConfig);
  const resetConfig = useMutation(api.workflows.resetConfig);
  const [active, setActive] = useState(initial.active);
  const [t, setT] = useState(initial.thresholds);
  const [o, setO] = useState(initial.options);
  const [escalations, setEscalations] = useState(initial.escalations);
  const [showAdvanced, setShowAdvanced] = useState(false);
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
      toast.success(tr("Heizungs-Workflow gespeichert", "Heating workflow saved"));
    } catch {
      toast.error(tr("Speichern fehlgeschlagen", "Failed to save"));
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    await resetConfig({ key: "heating" });
    toast.success(tr("Auf Standardwerte zurückgesetzt", "Reset to defaults"));
  };

  const coldAlert = t.coldAlertTempC ?? 15;
  const minStay = Math.max(coldAlert + 1, t.minTempStayC ?? 18);
  const hotAlert = Math.max(minStay + 1, t.hotAlertTempC ?? 25);
  const humWarn = t.humidityWarnPct ?? 60;
  const humAlert = Math.max(humWarn + 2, t.humidityAlertPct ?? 70);
  const checkInMin = t.targetTempCheckInC ?? 20;
  const checkInMax = Math.max(checkInMin + 1, t.targetTempCheckInMaxC ?? 22);

  const fmtTemp = (v: number) => `${formatTemp(v, lang)}°`;

  return (
    <>
      <WorkflowsHeader tab={tab} onTabChange={onTabChange} onSave={save} onReset={reset} saving={saving} />
      <div>
        <SettingBand
          title={tr("Raumklima-Bereiche", "Indoor climate ranges")}
          description={tr(
            "Alle Temperatur- und Feuchtigkeitsgrenzen direkt auf einer Skala statt einzelner Zahlenfelder.",
            "Configure all temperature and humidity thresholds directly on a visual scale.",
          )}
        >
          <ToggleRow
            label={tr("Heizungs-Workflow aktiv", "Heating workflow active")}
            hint={tr("Automatische Raumklima-Prüfung für alle Apartments", "Automatic climate monitoring for all apartments")}
            checked={active}
            onChange={setActive}
          />

          <div className="py-4">
            <div>
              <div className="text-[13.5px] text-sa-ink">{tr("Temperatur-Korridor", "Temperature corridor")}</div>
              <div className="mt-0.5 text-[12px] text-sa-muted">
                {tr(
                  "Ziehe die Marker für Kälte-Alarm, Komfortzone und Hitze-Warnung",
                  "Drag the markers for cold alert, comfort zone, and heat warning",
                )}
              </div>
            </div>

            <ZoneRangeSlider
              min={10}
              max={30}
              step={0.5}
              minGap={1}
              ticks={["10 °C", "15 °C", "20 °C", "25 °C", "30 °C"]}
              zones={[
                { to: coldAlert, color: "#f4c7c2" },
                { to: minStay, color: "#f5e3be" },
                { to: hotAlert, color: "#d9ebd0" },
                { to: 30, color: "#f4c7c2" },
              ]}
              thumbs={[
                { id: "cold", value: coldAlert, borderColor: "#e2665a", label: fmtTemp(coldAlert), ariaLabel: tr("Kritischer Kälte-Alarm", "Critical cold alert") },
                { id: "min", value: minStay, borderColor: "#c8932e", label: fmtTemp(minStay), ariaLabel: tr("Mindesttemperatur im Aufenthalt", "Minimum stay temperature") },
                { id: "hot", value: hotAlert, borderColor: "#e2665a", label: fmtTemp(hotAlert), ariaLabel: tr("Obergrenze zu warm", "Upper heat threshold") },
              ]}
              onChange={(idx, val) => {
                if (idx === 0) setNum("coldAlertTempC", val);
                else if (idx === 1) setNum("minTempStayC", val);
                else setNum("hotAlertTempC", val);
              }}
            />

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-red" />
                  {tr("Alarm", "Alert")}
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  &lt; {fmtTemp(coldAlert)}C
                </div>
              </div>
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-amber" />
                  {tr("Kalt", "Cold")}
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  {fmtTemp(coldAlert)} – {fmtTemp(minStay)}C
                </div>
              </div>
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-green" />
                  Ideal
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  {fmtTemp(minStay)} – {fmtTemp(hotAlert)}C
                </div>
              </div>
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-red" />
                  Warm
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  &gt; {fmtTemp(hotAlert)}C
                </div>
              </div>
            </div>
          </div>

          <div className="py-4">
            <div>
              <div className="text-[13.5px] text-sa-ink">{tr("Luftfeuchtigkeits-Grenzen", "Humidity thresholds")}</div>
              <div className="mt-0.5 text-[12px] text-sa-muted">
                {tr(
                  "Vorwarnung (gelb) und Schimmelgefahr-Alarm (rot) auf einem Balken",
                  "Warning (amber) and mold-risk alert (red) on one scale",
                )}
              </div>
            </div>

            <ZoneRangeSlider
              min={30}
              max={90}
              step={1}
              minGap={2}
              ticks={["30 %", "45 %", "60 %", "75 %", "90 %"]}
              zones={[
                { to: humWarn, color: "#d9ebd0" },
                { to: humAlert, color: "#f5e3be" },
                { to: 90, color: "#f4c7c2" },
              ]}
              thumbs={[
                { id: "hwarn", value: humWarn, borderColor: "#c8932e", label: `${humWarn}%`, ariaLabel: tr("Luftfeuchtigkeit erhöht ab", "Elevated humidity threshold") },
                { id: "halert", value: humAlert, borderColor: "#e2665a", label: `${humAlert}%`, ariaLabel: tr("Schimmelgefahr-Alarm ab", "Mold-risk alert threshold") },
              ]}
              onChange={(idx, val) => {
                if (idx === 0) setNum("humidityWarnPct", val);
                else setNum("humidityAlertPct", val);
              }}
            />

            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-green" />
                  Optimal
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  &lt; {humWarn} %
                </div>
              </div>
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-amber" />
                  {tr("Erhöht", "Elevated")}
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  {humWarn} – {humAlert - 1} %
                </div>
              </div>
              <div className="rounded-xl bg-sa-bg/85 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] text-sa-muted">
                  <span className="size-2 shrink-0 rounded-full bg-sa-red" />
                  {tr("Alarm", "Alert")}
                </div>
                <div className="mt-0.5 font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                  &ge; {humAlert} %
                </div>
              </div>
            </div>
          </div>
        </SettingBand>

        <SettingBand
          title={tr("Gast & Check-in", "Guest & check-in")}
          description={tr("Wohlfühlbereich vor der Anreise und Reaktion auf Gastmeldungen.", "Target range before arrival and response to guest reports.")}
        >
          <div className="py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="text-[13.5px] text-sa-ink">{tr("Zielbereich vor Check-in", "Target range before check-in")}</div>
                <div className="mt-0.5 text-[12px] text-sa-muted">
                  {tr(
                    `Gewünschter Temperaturbereich ${t.preCheckInWindowHours ?? 6} Std. vor Anreise`,
                    `Target temperature range ${t.preCheckInWindowHours ?? 6}h before arrival`,
                  )}
                </div>
              </div>
              <span className="font-mono text-[12px] font-medium text-sa-ink tabular-nums">
                {fmtTemp(checkInMin)} – {fmtTemp(checkInMax)}C
              </span>
            </div>

            <ZoneRangeSlider
              min={16}
              max={25}
              step={0.5}
              minGap={1}
              ticks={["16 °C", "19 °C", "22 °C", "25 °C"]}
              zones={[
                { to: checkInMin, color: "#ebebe6" },
                { to: checkInMax, color: "#d9ebd0" },
                { to: 25, color: "#ebebe6" },
              ]}
              thumbs={[
                { id: "cmin", value: checkInMin, borderColor: "#14352a", label: fmtTemp(checkInMin), ariaLabel: tr("Check-in Zieltemperatur Minimum", "Minimum check-in target temperature") },
                { id: "cmax", value: checkInMax, borderColor: "#14352a", label: fmtTemp(checkInMax), ariaLabel: tr("Check-in Zieltemperatur Maximum", "Maximum check-in target temperature") },
              ]}
              onChange={(idx, val) => {
                if (idx === 0) setNum("targetTempCheckInC", val);
                else setNum("targetTempCheckInMaxC", val);
              }}
            />
          </div>

          <ToggleRow
            label={tr("Gastmeldung startet sofort", "Guest report triggers immediately")}
            hint={tr("Bei Kälte-Meldung direkt ohne Sensor-Wartezeit starten", "Start workflow immediately on cold report without sensor delay")}
            checked={Boolean(o.guestReportImmediate ?? true)}
            onChange={(v) => setOpt("guestReportImmediate", v)}
          />
        </SettingBand>

        <SettingBand
          title={tr("Eskalation", "Escalation")}
          description={tr("Was passiert, wenn eine Störung nicht rechtzeitig gelöst wird.", "What happens when an issue is not resolved in time.")}
        >
          <EscalationRows steps={escalations} onChange={setEscalations} />
        </SettingBand>

        <div className="pt-5">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[12.5px] text-sa-muted transition-colors hover:text-sa-ink"
          >
            <ChevronDown className={cn("size-3.5 transition-transform", showAdvanced && "rotate-180")} />
            {tr("Zeitfenster & Wartezeiten", "Time windows & delays")}
          </button>

          {showAdvanced && (
            <div className="mt-4">
              <SettingBand
                title={tr("Erweitert", "Advanced")}
                description={tr("Wartezeit bei Temperaturabfall und Vorlaufzeit vor Check-in.", "Delay on temperature drop and pre-check-in lead time.")}
              >
                <NumberRow
                  label={tr("Dauer der Unterschreitung", "Low-temperature duration")}
                  hint={tr("Wartezeit bei zu niedriger Temperatur vor Alarm", "Wait time below threshold before alerting")}
                  value={t.minTempDurationMin ?? 30}
                  unit={tr("Min.", "min")}
                  min={5}
                  max={240}
                  onChange={(v) => setNum("minTempDurationMin", v)}
                />
                <NumberRow
                  label={tr("Check-in Vorlaufzeit", "Check-in lead time")}
                  hint={tr("Wie viele Stunden vor Anreise auf den Zielbereich geprüft wird", "Hours before arrival to check the target range")}
                  value={t.preCheckInWindowHours ?? 6}
                  unit={tr("Std.", "hrs")}
                  min={1}
                  max={24}
                  onChange={(v) => setNum("preCheckInWindowHours", v)}
                />
              </SettingBand>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function CustomRulesTab({ tab, onTabChange }: { tab: TabKey; onTabChange: (t: TabKey) => void }) {
  const { lang, t } = useI18n();
  const metricLabels = METRIC_LABELS[lang];
  const actionLabels = ACTION_LABELS[lang];
  const rules = useQuery(api.workflows.listRules);
  const createRule = useMutation(api.workflows.createRule);
  const toggleRule = useMutation(api.workflows.toggleRule);
  const removeRule = useMutation(api.workflows.removeRule);

  const [name, setName] = useState("");
  const [metric, setMetric] = useState<keyof typeof metricLabels>("offline_minutes");
  const [threshold, setThreshold] = useState(30);
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [scope, setScope] = useState("all");
  const [action, setAction] = useState<keyof typeof actionLabels>("reminder");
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
      toast.success(t("Regel angelegt", "Rule created"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Regel konnte nicht angelegt werden", "Could not create rule"));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (ruleId: Id<"alertRules">) => {
    await removeRule({ ruleId });
    toast.success(t("Regel gelöscht", "Rule deleted"));
  };

  const inputCls =
    "rounded-lg border border-sa-line bg-white px-3 py-1.5 text-[13px] text-sa-ink outline-none transition-colors focus:border-sa-brand";

  return (
    <>
      <WorkflowsHeader tab={tab} onTabChange={onTabChange} />
      <div>
        <SettingBand
          title={t("Neue Regel", "New rule")}
          description={t(
            "Eigene Wenn-Dann-Regel für Reminder, Tickets oder Priorität anlegen.",
            "Create a custom if-then rule for reminders, tickets, or priority escalation.",
          )}
        >
        <form onSubmit={submit} className="grid gap-3.5 py-4">
          <div className="grid gap-2.5 sm:grid-cols-[1fr_180px]">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("Name, z. B. Wien Sensor > 30 Min. aus", "Name, e.g. Vienna sensor offline > 30 min")}
              className={inputCls}
            />
            <select value={scope} onChange={(e) => setScope(e.target.value)} className={inputCls}>
              <option value="all">{t("Alle Apartments", "All apartments")}</option>
              <option value="Berlin">{t("Nur Berlin", "Berlin only")}</option>
              <option value="Wien">{t("Nur Wien", "Vienna only")}</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-[12px] font-medium text-sa-muted">{t("Wenn", "If")}</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as keyof typeof metricLabels)}
              className={inputCls}
            >
              {Object.entries(metricLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className={cn(inputCls, "w-20 text-right font-mono tabular-nums")}
            />
            <span className="text-[12px] text-sa-muted">{metricLabels[metric].unit}</span>

            {!metric.endsWith("_minutes") && (
              <>
                <span className="text-[12px] text-sa-muted">{t("für", "for")}</span>
                <input
                  type="number"
                  min={0}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className={cn(inputCls, "w-16 text-right font-mono tabular-nums")}
                />
                <span className="text-[12px] text-sa-muted">{t("Min.", "min")}</span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-[12px] font-medium text-sa-muted">{t("Dann", "Then")}</span>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as keyof typeof actionLabels)}
              className={inputCls}
            >
              {Object.entries(actionLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <span className="text-[12px] text-sa-muted">{t("an", "to")}</span>
            <select value={targetTeam} onChange={(e) => setTargetTeam(e.target.value)} className={inputCls}>
              {TARGET_TEAMS.map((team) => (
                <option key={team} value={team}>
                  {displayTeam(team, lang)}
                </option>
              ))}
            </select>

            <Button type="submit" disabled={busy || !name.trim()} className="ml-auto px-4 py-1.5 text-[12.5px]">
              <Plus className="size-3.5" /> {t("Hinzufügen", "Add")}
            </Button>
          </div>
        </form>
      </SettingBand>

      <SettingBand
        title={t("Aktive Regeln", "Active rules")}
        description={
          rules === undefined
            ? t("Lade Regeln …", "Loading rules …")
            : rules.length === 0
              ? t("Noch keine eigenen Regeln angelegt.", "No custom rules created yet.")
              : t(
                  `${rules.filter((r) => r.active).length} von ${rules.length} aktiv.`,
                  `${rules.filter((r) => r.active).length} of ${rules.length} active.`,
                )
        }
      >
        {rules === undefined ? (
          <div className="py-4">
            <LiveLoader />
          </div>
        ) : rules.length === 0 ? (
          <div className="py-6 text-[13px] text-sa-muted">
            {t(
              "Lege oben eine Regel an, z. B. einen Reminder wenn ein Gerät länger als 30 Min. aus ist.",
              "Create a rule above, e.g. a reminder when a device is offline for more than 30 min.",
            )}
          </div>
        ) : (
          rules.map((r) => (
            <div
              key={r._id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-3 py-3.5 transition-opacity",
                !r.active && "opacity-45",
              )}
            >
              <div className="min-w-[200px] flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13.5px] font-medium text-sa-ink">{r.name}</span>
                  <span className="text-[11.5px] text-sa-muted">
                    · {r.scope === "all" ? t("Alle Apartments", "All apartments") : r.scope === "Wien" && lang === "en" ? "Vienna" : r.scope}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] text-sa-muted">
                  {t("Wenn", "If")} {metricLabels[r.metric].label} {r.threshold} {metricLabels[r.metric].unit}
                  {!r.metric.endsWith("_minutes") && r.durationMinutes > 0 ? ` (${r.durationMinutes} ${t("Min.", "min")})` : ""} →{" "}
                  <span className="text-sa-ink">{actionLabels[r.action]}</span> {t("an", "to")} {displayTeam(r.targetTeam, lang)}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <Toggle
                  checked={r.active}
                  onChange={(active) => void toggleRule({ ruleId: r._id, active })}
                  label={r.name}
                />
                <button
                  type="button"
                  onClick={() => void handleRemove(r._id)}
                  title={t("Regel löschen", "Delete rule")}
                  className="grid size-7 place-items-center rounded-full text-sa-muted transition-colors hover:bg-sa-red-soft hover:text-sa-red"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </SettingBand>
      </div>
    </>
  );
}

function WorkflowsPage() {
  const configs = useQuery(api.workflows.getConfigs);
  const [tab, setTab] = useState<TabKey>("wlan");

  return (
    <div className="mx-auto max-w-[980px]">
      {configs === undefined ? (
        <>
          <WorkflowsHeader tab={tab} onTabChange={setTab} />
          <div className="py-10">
            <LiveLoader />
          </div>
        </>
      ) : tab === "wlan" ? (
        <WlanWorkflowEditor initial={configs.wlan} tab={tab} onTabChange={setTab} />
      ) : tab === "heating" ? (
        <HeatingWorkflowEditor initial={configs.heating} tab={tab} onTabChange={setTab} />
      ) : (
        <CustomRulesTab tab={tab} onTabChange={setTab} />
      )}
    </div>
  );
}
