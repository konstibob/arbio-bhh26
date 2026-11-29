import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useAction, useQuery } from "convex/react";
import { ChevronDown, ExternalLink, Loader2, Radio, RefreshCw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { Apartment } from "@/domain/types";
import type { Tone } from "@/features/apartments/condition";
import { Button, Dot, toneText } from "@/ui/primitives";

type Verdict = "outage" | "degraded" | "ok" | "unknown";

const DEFAULT_PROVIDER: Record<Apartment["city"], string> = {
  Berlin: "Vodafone",
  Wien: "Magenta",
};

const VERDICT_SHORT: Record<Verdict, { tone: Tone; label: string }> = {
  outage: { tone: "bad", label: "Störung" },
  degraded: { tone: "warn", label: "Eingeschränkt" },
  ok: { tone: "ok", label: "OK" },
  unknown: { tone: "idle", label: "Unklar" },
};

function cleanHost(url: string) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (host.includes("xn--allestrungen-9ib")) return "allestörungen.de";
    return host;
  } catch {
    return url;
  }
}

function shortSummary(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g);
  if (!sentences) return clean.slice(0, 180);
  const two = sentences.slice(0, 2).join(" ").trim();
  return two.length > 220 ? `${two.slice(0, 217)}…` : two;
}

function formatClock(ts: number) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(ts);
}

/**
 * Kompakter Provider-Status-Check direkt in der WLAN-Kopfzeile.
 * Kein Block unter dem Graphen: ein Klick startet die Suche und blendet das Ergebnis sanft oben ein.
 */
export function useProviderAgent({
  apartment,
  address,
  internetProvider,
}: {
  apartment: Apartment;
  address?: string;
  internetProvider?: string;
}) {
  const provider = internetProvider?.trim() || DEFAULT_PROVIDER[apartment.city] || "Vodafone";
  const checks = useQuery(api.providerStatus.listByUnit, { unitExternalId: apartment.id });
  const runCheck = useAction(api.providerStatus.check);

  const [starting, setStarting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const lastFinishedRef = useRef<string | null>(null);

  const latest = checks?.[0];
  const isRunning = starting || latest?.status === "running";

  // Beim ersten fertigen Ergebnis nach einem Klick kurz aufklappen, damit das Resultat direkt sichtbar ist.
  useEffect(() => {
    if (latest?.status === "done" && latest._id !== lastFinishedRef.current && lastFinishedRef.current !== null) {
      setExpanded(true);
    }
    if (latest) {
      lastFinishedRef.current = latest._id;
    }
  }, [latest?._id, latest?.status]);

  useEffect(() => {
    setExpanded(false);
    lastFinishedRef.current = null;
  }, [apartment.id]);

  const trigger = async () => {
    if (isRunning) return;
    setStarting(true);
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

  const control = (
    <div className="inline-flex items-center gap-1.5">
      {!latest && !isRunning ? (
        <Button onClick={trigger} className="px-3.5 py-1.5 text-[12px]">
          <Radio className="size-3.5" /> {provider} prüfen
        </Button>
      ) : isRunning ? (
        <span
          className="inline-flex items-center gap-2 rounded-full bg-sa-brand/10 px-3.5 py-1.5 text-[12px] text-sa-brand transition-all duration-300 animate-in fade-in slide-in-from-bottom-1"
        >
          <Loader2 className="size-3.5 animate-spin" />
          Prüfe {provider}…
        </span>
      ) : latest?.status === "done" && latest.verdict ? (
        <div className="inline-flex items-center gap-1 rounded-full border border-sa-line bg-sa-bg/80 p-0.5 pl-3 text-[12px] transition-all duration-300 animate-in fade-in slide-in-from-bottom-1">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-2 py-0.5 pr-1 text-left"
          >
            <Dot tone={VERDICT_SHORT[latest.verdict].tone} />
            <span className={toneText(VERDICT_SHORT[latest.verdict].tone)}>
              {latest.provider}: {VERDICT_SHORT[latest.verdict].label}
            </span>
            <span className="text-[11px] text-sa-muted">{formatClock(latest.finishedAt ?? latest.startedAt)}</span>
            <ChevronDown className={`size-3.5 text-sa-muted transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
          </button>
          <button
            type="button"
            onClick={trigger}
            title={`${provider} erneut prüfen`}
            className="rounded-full p-1 text-sa-muted transition-colors hover:bg-sa-chip hover:text-sa-ink"
          >
            <RefreshCw className="size-3" />
          </button>
        </div>
      ) : (
        <Button onClick={trigger} variant="ghost" className="px-3 py-1.5 text-[12px] text-sa-red">
          <RefreshCw className="size-3" /> {provider} erneut prüfen
        </Button>
      )}
    </div>
  );

  const details =
    expanded && latest?.status === "done" && latest.verdict ? (
      <div className="mt-3 flex items-start justify-between gap-4 rounded-xl border border-sa-line bg-sa-bg/60 px-3.5 py-2.5 text-[12px] transition-all duration-200 animate-in fade-in slide-in-from-top-1">
        <div className="min-w-0 space-y-2">
          {latest.summary && <p className="leading-relaxed text-sa-ink">{shortSummary(latest.summary)}</p>}
          {latest.sources.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {latest.sources.slice(0, 3).map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-sa-card px-2 py-0.5 text-[11px] text-sa-muted transition-colors hover:text-sa-ink"
                  title={src.title}
                >
                  {cleanHost(src.url)}
                  <ExternalLink className="size-2.5" />
                </a>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label="Details schließen"
          className="shrink-0 rounded-full p-1 text-sa-muted hover:bg-sa-chip hover:text-sa-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>
    ) : null;

  return { control, details };
}
