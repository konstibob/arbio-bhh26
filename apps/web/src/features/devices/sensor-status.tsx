import { useId, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@my-better-t-app/ui/components/tooltip";
import { cn } from "@my-better-t-app/ui/lib/utils";
import { humidityDrops, temperatureBand, type SensorHealth, type Wifi } from "./sensor-health";
import { useRequestReading } from "./request-reading";

const wifiText = { good: "WLAN gut", weak: "WLAN schwach", off: "Kein WLAN", unknown: "WLAN unbekannt" };
const wifiColor = { good: "text-[#248448]", weak: "text-[#ae8106]", off: "text-sa-red", unknown: "text-sa-muted/55" };
const degrees = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function WifiSymbol({ state }: { state: Wifi }) {
  const mask = useId();
  const off = state === "off";
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0" fill="currentColor">
    {off && <defs><mask id={mask}>
      <rect width="24" height="24" fill="white" />
      <path d="m4 3 16 18" stroke="black" strokeWidth="4.5" strokeLinecap="round" />
    </mask></defs>}
    <g mask={off ? `url(#${mask})` : undefined}>
      {state !== "weak" && <>
        <path d="M1 7.9a17.4 17.4 0 0 1 22 0l-1.8 2a14.6 14.6 0 0 0-18.4 0Z" />
        <path d="M4.4 11.6a12 12 0 0 1 15.2 0l-1.8 2a9.2 9.2 0 0 0-11.6 0Z" />
      </>}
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
  return <svg aria-hidden="true" viewBox="0 0 20 20" className="size-[18px] shrink-0">
    {dropLayouts[drops || 1].map(([x, y, height]) =>
      <path key={x} transform={`translate(${x} ${y}) scale(${height / 14})`}
        d="M5 .35c-.22 0-.41.15-.53.37C3.15 3.13.25 6.34.25 9.08a4.75 4.75 0 0 0 9.5 0c0-2.74-2.9-5.95-4.22-8.36C5.41.5 5.22.35 5 .35Z"
        fill={drops ? "currentColor" : "none"} stroke={drops ? "none" : "currentColor"} strokeWidth="1.2" />
    )}
  </svg>;
}

function SensorIndicator({ sending }: { sending: boolean }) {
  const [open, setOpen] = useState(false);
  const label = sending ? "Sensor sendet" : "Sensor sendet nicht";
  return <Tooltip open={open} onOpenChange={setOpen}>
    <TooltipTrigger type="button" aria-label={label} delay={180} closeOnClick={false} onClick={() => setOpen(true)}
      className="inline-grid size-8 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-1">
      <svg aria-hidden="true" viewBox="0 0 20 20" className={cn("size-5", sending ? "text-[#248448]" : "text-sa-red")}>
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

export function SensorStatus({ health: h, hardwareId, demo }: { health: SensorHealth; hardwareId?: string; demo?: boolean }) {
  const { request, busy } = useRequestReading();
  const wifiTitle = wifiText[h.wifi] + (h.rssi === undefined ? "" : ` · ${h.rssi} dBm`);
  const drops = h.humidity === undefined ? 0 : humidityDrops(h.humidity);
  const humidityTitle = drops === 3 ? "Schimmelgefahr bei anhaltend hoher Luftfeuchte" : drops === 2 ? "Erhöhte Luftfeuchte" : "Luftfeuchtigkeit";
  const band = h.temperature === undefined ? undefined : temperatureBand(h.temperature);
  const canRequest = !!hardwareId && import.meta.env.DEV;
  const refreshTitle = canRequest ? "Sensordaten jetzt anfragen" : demo ? "Demo-Sensor" : hardwareId ? "Direktabruf im lokalen Dashboard" : "Kein abrufbarer WLAN-Sensor";
  const refreshGlyph = <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" className={cn("size-4", busy && "motion-safe:animate-spin")}>
    <path d="M3.4 7.7a7 7 0 0 1 12-2.1l1.2 1.5m0-4v4h-4M16.6 12.3a7 7 0 0 1-12 2.1l-1.2-1.5m0 4v-4h4" />
  </svg>;
  const refreshClass = "relative z-10 ml-auto inline-grid size-8 shrink-0 place-items-center rounded-full bg-sa-bg text-sa-muted hover:bg-sa-chip hover:text-sa-ink focus-visible:outline-2 disabled:opacity-40";
  return <div className="relative -ml-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-tight tabular-nums">
    <SensorIndicator sending={h.sending} />
    <span role="img" aria-label={wifiTitle} title={wifiTitle} className={wifiColor[h.wifi]}><WifiSymbol state={h.wifi} /></span>
    <span role="img" aria-label={`${humidityTitle} · ${h.humidity ?? "–"} %`} title={humidityTitle}
      className={cn("inline-flex items-center", !drops && "text-sa-muted", drops === 3 && "text-sa-red motion-safe:animate-pulse")}>
      <HumidityIcon drops={drops} />
      <span className="ml-1">{h.humidity === undefined ? "–" : Math.round(h.humidity)} %</span>
    </span>
    <span title="Temperatur" className={cn("font-medium whitespace-nowrap", !band && "text-sa-muted",
      band === "hot" && "text-sa-red", (band === "cold" || band === "cold-alert") && "text-blue-700",
      band === "cold-alert" && "motion-safe:animate-pulse")}>
      {h.temperature === undefined ? "–" : degrees.format(h.temperature)} °C
    </span>
    {!import.meta.env.DEV && hardwareId ? <a href="http://localhost:3001/devices" aria-label={refreshTitle} title={refreshTitle}
      className={refreshClass}>
      {refreshGlyph}
    </a> : <button type="button" disabled={!canRequest || busy} aria-label={refreshTitle} title={refreshTitle} aria-busy={busy}
      onClick={() => hardwareId && void request(hardwareId)}
      className={refreshClass}>
      {refreshGlyph}
    </button>}
  </div>;
}
