import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useAction, useMutation, useQuery } from "convex/react";
import { ChevronDown, ExternalLink, Loader2, Radio, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { Apartment } from "@/domain/types";
import type { Tone } from "@/features/apartments/condition";
import { Button, Dot, toneText } from "@/ui/primitives";

type Verdict = "outage" | "degraded" | "ok" | "unknown";

const MAX_RUNNING_MS = 25_000;

const PROVIDERS_BY_CITY: Record<Apartment["city"], string[]> = {
  Berlin: ["Telekom", "Vodafone", "PYUR", "O2"],
  Wien: ["Magenta", "A1", "Drei"],
};

function defaultProvider(apartment: Apartment): string {
  if (/kanalblick/i.test(apartment.name) || /kanalblick/i.test(apartment.building)) return "Vodafone";
  const pool = PROVIDERS_BY_CITY[apartment.city] ?? PROVIDERS_BY_CITY.Berlin;
  let hash = 0;
  const key = `${apartment.id}-${apartment.name}`;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length]!;
}

function verdictMeta(verdict: Verdict, provider: string, city: string): { tone: Tone; label: string } {
  switch (verdict) {
    case "outage":
      return { tone: "bad", label: `${provider}-Störung in ${city}` };
    case "degraded":
      return { tone: "warn", label: `${provider}: einzelne Meldungen` };
    case "ok":
      return { tone: "ok", label: `${provider}-Netz stabil` };
    default:
      return { tone: "idle", label: `${provider}-Status unklar` };
  }
}

function cleanHost(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (host.includes("xn--allestrungen-9ib")) return "allestörungen.de";
    return host;
  } catch {
    return url;
  }
}

function formatClock(ts: number) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(ts);
}

/**
 * Kompakter Provider-Netz-Check im Apartment-Header.
 * Öffnet Ergebnis-Details als schwebendes Popover; laufende Checks lassen sich abbrechen oder laufen nach 25 s sauber aus.
 */
export function ProviderAgentControl({
  apartment,
  address,
  internetProvider,
}: {
  apartment: Apartment;
  address?: string;
  internetProvider?: string;
}) {
  const provider = internetProvider?.trim() || defaultProvider(apartment);
  const checks = useQuery(api.providerStatus.listByUnit, { unitExternalId: apartment.id });
  const runCheck = useAction(api.providerStatus.check);
  const cancelCheck = useMutation(api.providerStatus.cancelCheck);

  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const lastFinishedRef = useRef<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const latest = checks?.[0];
  const staleRunning = latest?.status === "running" && nowTick - latest.startedAt > MAX_RUNNING_MS;
  const isRunning = starting || (latest?.status === "running" && !staleRunning);

  // Automatisch nach MAX_RUNNING_MS beenden, falls ein Check hängen bleibt.
  useEffect(() => {
    if (latest?.status !== "running") return;
    const remaining = Math.max(0, MAX_RUNNING_MS - (Date.now() - latest.startedAt)) + 100;
    const timer = setTimeout(() => {
      setNowTick(Date.now());
      void cancelCheck({ checkId: latest._id }).catch(() => {});
    }, remaining);
    return () => clearTimeout(timer);
  }, [latest?._id, latest?.status, latest?.startedAt, cancelCheck]);

  useEffect(() => {
    if (latest?.status === "done" && latest._id !== lastFinishedRef.current && lastFinishedRef.current !== null) {
      setOpen(true);
    }
    if (latest) {
      lastFinishedRef.current = latest._id;
    }
  }, [latest?._id, latest?.status]);

  useEffect(() => {
    setOpen(false);
    lastFinishedRef.current = null;
  }, [apartment.id]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const trigger = async () => {
    if (isRunning) return;
    setStarting(true);
    setNowTick(Date.now());
    lastFinishedRef.current = latest?._id ?? "";
    try {
      await runCheck({
        unitExternalId: apartment.id,
        apartmentName: apartment.name,
        city: apartment.city,
        address: address || undefined,
        provider,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Provider-Prüfung fehlgeschlagen");
    } finally {
      setStarting(false);
    }
  };

  const abort = async () => {
    setStarting(false);
    if (latest?.status === "running") {
      try {
        await cancelCheck({ checkId: latest._id });
      } catch {
        // Ignorieren, falls bereits abgeschlossen
      }
    }
  };

  const meta = latest?.verdict ? verdictMeta(latest.verdict, latest.provider, apartment.city) : null;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      {isRunning ? (
        <span className="inline-flex items-center gap-2 rounded-full bg-sa-brand/10 py-1 pr-1.5 pl-3.5 text-[12px] text-sa-brand transition-all duration-300 animate-in fade-in slide-in-from-bottom-1">
          <Loader2 className="size-3.5 animate-spin" />
          Prüfe {provider}-Netz…
          <button
            type="button"
            onClick={abort}
            title="Prüfung abbrechen"
            aria-label="Prüfung abbrechen"
            className="rounded-full p-1 text-sa-brand/70 transition-colors hover:bg-sa-brand/15 hover:text-sa-brand"
          >
            <X className="size-3" />
          </button>
        </span>
      ) : latest?.status === "done" && meta ? (
        <div className="inline-flex items-center gap-1 rounded-full border border-sa-line bg-sa-card p-0.5 pl-3 text-[12px] transition-all duration-300 animate-in fade-in slide-in-from-bottom-1">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-2 py-0.5 pr-1 text-left"
          >
            <Dot tone={meta.tone} />
            <span className={toneText(meta.tone)}>{meta.label}</span>
            <span className="text-[11px] text-sa-muted">{formatClock(latest.finishedAt ?? latest.startedAt)}</span>
            <ChevronDown className={`size-3.5 text-sa-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
          <button
            type="button"
            onClick={trigger}
            title={`${provider}-Netz erneut prüfen`}
            className="rounded-full p-1 text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-ink"
          >
            <RefreshCw className="size-3" />
          </button>
        </div>
      ) : (
        <Button onClick={trigger} variant="ghost" className="px-3.5 py-1.5 text-[12px]">
          <Radio className="size-3.5 text-sa-brand" /> {provider}-Netz prüfen
        </Button>
      )}

      {open && latest?.status === "done" && meta && (
        <div
          role="dialog"
          aria-label={`Provider-Status ${latest.provider}`}
          className="absolute top-full left-0 z-30 mt-2 w-[380px] max-w-[calc(100vw-2rem)] rounded-2xl border border-sa-line bg-sa-card p-4 shadow-lg transition-all duration-150 animate-in fade-in zoom-in-95"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12px]">
              <Dot tone={meta.tone} />
              <span className={`font-medium ${toneText(meta.tone)}`}>
                {latest.provider} · {apartment.city}
              </span>
              <span className="text-[11px] text-sa-muted">{formatClock(latest.finishedAt ?? latest.startedAt)}</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Schließen"
              className="rounded-full p-1 text-sa-muted hover:bg-sa-chip hover:text-sa-ink"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {latest.summary && (
            <p className="mt-2.5 max-h-56 overflow-y-auto text-[12.5px] leading-relaxed text-sa-ink">
              {latest.summary}
            </p>
          )}

          {latest.sources.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-sa-line pt-2.5">
              {latest.sources.slice(0, 3).map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-sa-bg px-2.5 py-0.5 text-[11px] text-sa-muted transition-colors hover:text-sa-ink"
                  title={src.title}
                >
                  {cleanHost(src.url)}
                  <ExternalLink className="size-2.5" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
