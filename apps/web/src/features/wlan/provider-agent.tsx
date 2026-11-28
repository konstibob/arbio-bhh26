import { api } from "@my-better-t-app/backend/convex/_generated/api";
import { useAction, useQuery } from "convex/react";
import { Check, CheckCircle2, Copy, ExternalLink, Loader2, Radio } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { Apartment } from "@/domain/types";
import type { Tone } from "@/features/apartments/condition";
import { Button, Dot, MonoLabel, Segmented, toneText } from "@/ui/primitives";

const PROVIDERS_BY_CITY: Record<Apartment["city"], string[]> = {
  Berlin: ["Vodafone", "Telekom", "PYUR", "O2"],
  Wien: ["Magenta", "A1", "Drei"],
};

type Verdict = "outage" | "degraded" | "ok" | "unknown";

const VERDICT_META: Record<Verdict, { tone: Tone; label: string }> = {
  outage: { tone: "bad", label: "Provider-Störung wahrscheinlich" },
  degraded: { tone: "warn", label: "Mögliche Beeinträchtigung im Gebiet" },
  ok: { tone: "ok", label: "Keine Großstörung gemeldet" },
  unknown: { tone: "idle", label: "Status unklar" },
};

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function formatTime(ts: number) {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(ts);
}

/** Live-Recherche-Agent im WLAN-Panel: prüft per Tavily aktuelle Provider-Störungen & schlägt eine Gast-Nachricht vor. */
export function ProviderAgent({ apartment, address }: { apartment: Apartment; address?: string }) {
  const providers = PROVIDERS_BY_CITY[apartment.city] ?? PROVIDERS_BY_CITY.Berlin;
  const [provider, setProvider] = useState(providers[0]);
  const [lang, setLang] = useState<"de" | "en">("de");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    setProvider((PROVIDERS_BY_CITY[apartment.city] ?? PROVIDERS_BY_CITY.Berlin)[0]);
  }, [apartment.city, apartment.id]);

  const checks = useQuery(api.providerStatus.listByUnit, { unitExternalId: apartment.id });
  const runCheck = useAction(api.providerStatus.check);

  const latest = checks?.[0];
  const isRunning = starting || latest?.status === "running";

  const triggerSearch = async () => {
    if (isRunning) return;
    setStarting(true);
    try {
      await runCheck({
        unitExternalId: apartment.id,
        apartmentName: apartment.name,
        city: apartment.city,
        address: address || undefined,
        provider,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Provider-Recherche fehlgeschlagen");
    } finally {
      setStarting(false);
    }
  };

  const copyDraft = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Gast-Nachricht kopiert");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      toast.error("Kopieren fehlgeschlagen");
    }
  };

  return (
    <div className="mt-6 border-t border-sa-line pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Radio className="size-4 text-sa-brand" />
          <div>
            <div className="flex items-center gap-2 text-[14px]">
              <span>Provider-Agent</span>
              <MonoLabel className="rounded-full bg-sa-chip px-2 py-0.5 text-[10px]">Tavily Live</MonoLabel>
            </div>
            <div className="text-[12px] text-sa-muted">
              Prüft aktuelle Störungen & Uptime für {apartment.city}
              {address ? ` (${address})` : ""}
            </div>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {providers.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProvider(p)}
                disabled={isRunning}
                className={`rounded-full px-3 py-1 text-[12px] transition-colors disabled:opacity-50 ${
                  provider === p ? "bg-sa-chip text-sa-ink" : "border border-sa-line text-sa-muted hover:text-sa-ink"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
          <Button onClick={triggerSearch} disabled={isRunning} className="px-4 py-1.5">
            {isRunning ? (
              <>
                <Loader2 className="size-3.5 animate-spin" /> Prüft…
              </>
            ) : (
              <>{provider} prüfen</>
            )}
          </Button>
        </div>
      </div>

      {latest && (
        <div className="mt-4 space-y-3 rounded-2xl border border-sa-line bg-sa-bg/50 p-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <MonoLabel>
                Agent-Verlauf · {latest.provider} · {formatTime(latest.startedAt)}
              </MonoLabel>
              {latest.status === "running" && (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-sa-brand">
                  <Loader2 className="size-3 animate-spin" /> Live
                </span>
              )}
            </div>
            <ul className="space-y-1">
              {latest.steps.map((step, idx) => {
                const isLastRunning = latest.status === "running" && idx === latest.steps.length - 1;
                return (
                  <li key={`${step.at}-${idx}`} className="flex items-start gap-2 text-[12px]">
                    {isLastRunning ? (
                      <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-sa-brand" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-sa-green" />
                    )}
                    <div className="min-w-0">
                      <span className="text-sa-ink">{step.label}</span>
                      {step.detail && <div className="truncate text-[11px] text-sa-muted">{step.detail}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {latest.status === "done" && latest.verdict && (
            <div className="space-y-3 border-t border-sa-line pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <Dot tone={VERDICT_META[latest.verdict].tone} />
                <span className={`font-medium ${toneText(VERDICT_META[latest.verdict].tone)}`}>
                  {VERDICT_META[latest.verdict].label}
                </span>
              </div>

              {latest.summary && (
                <p className="rounded-xl bg-sa-card p-3 text-[13px] leading-relaxed text-sa-ink">{latest.summary}</p>
              )}

              {latest.sources.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {latest.sources.map((src) => (
                    <a
                      key={src.url}
                      href={src.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-sa-line bg-sa-card px-2.5 py-1 text-[11px] text-sa-muted transition-colors hover:border-sa-brand hover:text-sa-ink"
                      title={src.title}
                    >
                      <span className="max-w-[200px] truncate">{hostOf(src.url)}</span>
                      <ExternalLink className="size-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {(latest.draftMessageDe || latest.draftMessageEn) && (
                <div className="rounded-xl border border-sa-line bg-sa-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <MonoLabel>Vorschlag für Gast-Nachricht</MonoLabel>
                    <div className="flex items-center gap-2">
                      <Segmented
                        value={lang}
                        options={[
                          { value: "de", label: "DE" },
                          { value: "en", label: "EN" },
                        ]}
                        onChange={setLang}
                        className="text-[11px]"
                      />
                      <Button
                        variant="ghost"
                        className="px-2.5 py-1 text-[12px]"
                        onClick={() =>
                          copyDraft(
                            latest._id,
                            (lang === "de" ? latest.draftMessageDe : latest.draftMessageEn) ?? "",
                          )
                        }
                      >
                        {copiedId === latest._id ? (
                          <>
                            <Check className="size-3 text-sa-green" /> Kopiert
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" /> Kopieren
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-sa-ink">
                    {lang === "de" ? latest.draftMessageDe : latest.draftMessageEn}
                  </p>
                </div>
              )}
            </div>
          )}

          {latest.status === "error" && (
            <div className="rounded-xl border border-sa-red/30 bg-sa-red/5 p-3 text-[12px] text-sa-red">
              {latest.error || "Unbekannter Fehler bei der Recherche."}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
