import { useId, useState } from "react";
import { Thermometer } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@my-better-t-app/ui/components/tooltip";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { formatCompactTemp } from "@/domain/format";
import type { Language } from "@/domain/i18n";
import { useI18n } from "@/domain/store";
import { humidityDrops, temperatureBand, type SensorHealth, type Wifi } from "./sensor-health";
import { useRequestReading } from "./request-reading";
import { useWorkflowThresholds } from "@/features/workflows/thresholds";

const wifiText: Record<Language, Record<Wifi, string>> = {
  de: { good: "WLAN gut", weak: "WLAN schwach", off: "Kein WLAN", unknown: "WLAN unbekannt" },
  en: { good: "Wi-Fi good", weak: "Wi-Fi weak", off: "No Wi-Fi", unknown: "Wi-Fi unknown" },
};
const wifiShort: Record<Language, Record<Wifi, string>> = {
  de: { good: "Gut", weak: "Schwach", off: "Aus", unknown: "–" },
  en: { good: "Good", weak: "Weak", off: "Off", unknown: "–" },
};
const wifiChipClass = {
  good: "bg-sa-green-soft text-[#248448]",
  weak: "bg-sa-amber-soft text-[#9c7106]",
  off: "bg-sa-red-soft text-[#c94c40]",
  unknown: "bg-sa-bg font-normal text-sa-muted",
};

function WifiSymbol({ state }: { state: Wifi }) {
  const mask = useId();
  const off = state === "off";
  const weak = state === "weak";
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5 shrink-0" fill="currentColor">
    {off && <defs><mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <path d="m4 3 16 18" stroke="black" strokeWidth="4.5" strokeLinecap="round" />
    </mask></defs>}
    <g mask={off ? `url(#${mask})` : undefined}>
      <path d="M1 7.9a17.4 17.4 0 0 1 22 0l-1.8 2a14.6 14.6 0 0 0-18.4 0Z" className={weak ? "opacity-20" : undefined} />
      <path d="M4.4 11.6a12 12 0 0 1 15.2 0l-1.8 2a9.2 9.2 0 0 0-11.6 0Z" className={weak ? "opacity-20" : undefined} />
      <path d="M7.8 15.3a6.6 6.6 0 0 1 8.4 0l-1.8 2a3.8 3.8 0 0 0-4.8 0Z" />
      <circle cx="12" cy="19.5" r="1.4" />
    </g>
    {off && <path d="m4 3 16 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
  </svg>;
}

// x, y and height in a shared 20 × 20 box. Each drop has room for its own silhouette.
const dropLayouts = {
  1: [[4.3, 2, 16]],
  2: [[11, 1, 10], [2.3, 6, 13]],
  3: [[1.7, 1, 8.8], [12, 1, 8.8], [5.65, 7.6, 12.2]],
} as const;

function HumidityIcon({ drops }: { drops: 0 | 1 | 2 | 3 }) {
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[13px] shrink-0">
    {dropLayouts[drops || 1].map(([x, y, height]) =>
      <path key={x} transform={`translate(${x} ${y}) scale(${height / 14})`}
        d="M5 .35c-.22 0-.41.15-.53.37C3.15 3.13.25 6.34.25 9.08a4.75 4.75 0 0 0 9.5 0c0-2.74-2.9-5.95-4.22-8.36C5.41.5 5.22.35 5 .35Z"
        fill={drops ? "currentColor" : "none"} stroke={drops ? "none" : "currentColor"} strokeWidth="1.2" />
    )}
  </svg>;
}

export function SensorIndicator({ sending, className }: { sending: boolean; className?: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const label = sending ? t("Sensor sendet", "Sensor online") : t("Sensor sendet nicht", "Sensor offline");
  return <Tooltip open={open} onOpenChange={setOpen}>
    <TooltipTrigger type="button" aria-label={label} delay={180} closeOnClick={false} onClick={() => setOpen(true)}
      className={cn("relative z-10 inline-grid size-5 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1", className)}>
      <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-[17px]", sending ? "text-[#248448]" : "text-sa-red")}>
        <circle cx="10" cy="10" r="8.6" fill="currentColor" />
        <path d={sending ? "m5.9 10.1 2.65 2.7 5.65-6.1" : "m7.25 7.25 5.5 5.5m0-5.5-5.5 5.5"}
          fill="none" stroke="white" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </TooltipTrigger>
    <TooltipContent role="tooltip" sideOffset={3} className="rounded-md bg-neutral-800 px-2 py-1 text-[11px] font-medium text-white shadow-sm [&>[data-side]]:hidden">
      {label}
    </TooltipContent>
  </Tooltip>;
}

export function SensorRefreshButton({
  hardwareId,
  demo,
  size = "md",
  className,
}: {
  hardwareId?: string;
  demo?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const { t } = useI18n();
  const { request, busy } = useRequestReading();
  const canRequest = !!hardwareId && import.meta.env.DEV;
  const refreshTitle = canRequest
    ? t("Sensordaten jetzt anfragen", "Poll sensor data now")
    : demo
      ? t("Automatische Überwachung aktiv", "Automatic monitoring active")
      : hardwareId
        ? t("Direktabruf im lokalen Dashboard", "Direct polling in local dashboard")
        : t("Kein abrufbarer WLAN-Sensor", "No pollable Wi-Fi sensor");
  const refreshGlyph = <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={cn(size === "sm" ? "size-3" : "size-3.5", busy && "motion-safe:animate-spin")}>
    <path d="M3.4 7.7a7 7 0 0 1 12-2.1l1.2 1.5m0-4v4h-4M16.6 12.3a7 7 0 0 1-12 2.1l-1.2-1.5m0 4v-4h4" />
  </svg>;
  const refreshClass = cn(
    "relative z-10 inline-grid shrink-0 place-items-center rounded-full bg-sa-bg text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-ink focus-visible:outline-2 disabled:opacity-45",
    size === "sm" ? "size-6" : "size-7",
    className,
  );
  if (!import.meta.env.DEV && hardwareId) {
    return <a href="http://localhost:3001/devices" aria-label={refreshTitle} title={refreshTitle} className={refreshClass}>
      {refreshGlyph}
    </a>;
  }
  return <button type="button" disabled={!canRequest || busy} aria-label={refreshTitle} title={refreshTitle} aria-busy={busy}
    onClick={() => hardwareId && void request(hardwareId)}
    className={refreshClass}>
    {refreshGlyph}
  </button>;
}

export function SensorStatus({
  health: h,
  hardwareId,
  demo,
  showIndicator = true,
  showRefresh = true,
}: {
  health: SensorHealth;
  hardwareId?: string;
  demo?: boolean;
  showIndicator?: boolean;
  showRefresh?: boolean;
}) {
  const { lang, t } = useI18n();
  const thresholds = useWorkflowThresholds();
  const wifiTitle = wifiText[lang][h.wifi] + (h.rssi === undefined ? "" : ` · ${h.rssi} dBm`);
  const drops = h.humidity === undefined ? 0 : humidityDrops(h.humidity, thresholds);
  const humidityTitle =
    drops === 3
      ? t("Schimmelgefahr bei anhaltend hoher Luftfeuchtigkeit", "Mold risk from sustained high humidity")
      : drops === 2
        ? t("Erhöhte Luftfeuchtigkeit", "Elevated humidity")
        : t("Luftfeuchtigkeit", "Humidity");
  const band = h.temperature === undefined ? undefined : temperatureBand(h.temperature, thresholds);
  const chipBase = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-medium leading-tight whitespace-nowrap";

  return <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
    {showIndicator && <SensorIndicator sending={h.sending} className="mr-0.5" />}
    <span role="img" aria-label={wifiTitle} title={wifiTitle} className={cn(chipBase, wifiChipClass[h.wifi])}>
      <WifiSymbol state={h.wifi} />
      <span>{wifiShort[lang][h.wifi]}</span>
    </span>
    <span title={t("Temperatur", "Temperature")} className={cn(
      chipBase,
      !band && "bg-sa-bg font-normal text-sa-muted",
      band === "normal" && "bg-sa-bg text-sa-ink",
      band === "hot" && "bg-sa-red-soft text-[#c94c40]",
      (band === "cold" || band === "cold-alert") && "bg-blue-50 text-blue-700",
      band === "cold-alert" && "motion-safe:animate-pulse",
    )}>
      <Thermometer aria-hidden="true" className="size-[13px] shrink-0 opacity-65" />
      <span>{h.temperature === undefined ? "–" : formatCompactTemp(h.temperature, lang)} °C</span>
    </span>
    <span role="img" aria-label={`${humidityTitle} · ${h.humidity ?? "–"} %`} title={humidityTitle}
      className={cn(
        chipBase,
        !drops && "bg-sa-bg font-normal text-sa-muted",
        (drops === 1 || drops === 2) && "bg-sa-bg text-sa-ink",
        drops === 3 && "bg-sa-red-soft text-[#c94c40] motion-safe:animate-pulse",
      )}>
      <HumidityIcon drops={drops} />
      <span>{h.humidity === undefined ? "–" : Math.round(h.humidity)} %</span>
    </span>
    {showRefresh && <SensorRefreshButton hardwareId={hardwareId} demo={demo} className="ml-auto" />}
  </div>;
}
