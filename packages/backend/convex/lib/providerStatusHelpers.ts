export type ProviderVerdict = "outage" | "degraded" | "ok" | "unknown";

export interface ProviderSource {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}

const STRONG_OUTAGE_RE =
  /\b(großstörung|totalausfall|netzausfall|internetausfall|glasfaser[- ]?störung|major outage|fiber outage|service outage|aktuell(?:e|en)? störung(?:en)?|störung gemeldet|ausfall gemeldet|down right now|aktuell gestört)\b/i;

const DEGRADED_RE =
  /\b(störung|störungen|probleme|beeinträchtigung|wartung|einschränkung|unterbrechung|langsam|instabil|outage|issues|disruption|maintenance|degraded)\b/i;

const NO_OUTAGE_RE =
  /\b(keine störung(?:en)?|keine aktuellen störungen|keine probleme|alles funktioniert|normalbetrieb|no (?:current |known )?outages?|no problems|all systems operational|operating normally)\b/i;

export function buildSearchQuery({
  provider,
  city,
  address,
  question,
}: {
  provider: string;
  city: string;
  address?: string;
  question?: string;
}): string {
  const cleanProvider = provider.trim() || "Internet";
  const cleanCity = city.trim();
  const zipMatch = address?.match(/\b\d{4,5}\b/);
  const location = [zipMatch?.[0], cleanCity].filter(Boolean).join(" ");
  const custom = question?.trim();

  if (custom) {
    return `${cleanProvider} ${location} ${custom} Störung aktuell`.replace(/\s+/g, " ").trim();
  }
  return `${cleanProvider} Internet Störung ${location} aktuell Status Ausfall`.replace(/\s+/g, " ").trim();
}

export function classifyProviderResult(answer: string | undefined, sources: ProviderSource[]): ProviderVerdict {
  const combined = [answer ?? "", ...sources.map((s) => `${s.title} ${s.snippet}`)].join(" \n ");
  if (!combined.trim()) return "unknown";

  const hasNoOutage = NO_OUTAGE_RE.test(answer ?? "") || (sources.length > 0 && NO_OUTAGE_RE.test(combined) && !STRONG_OUTAGE_RE.test(answer ?? ""));
  if (hasNoOutage && !STRONG_OUTAGE_RE.test(answer ?? "")) {
    return "ok";
  }
  if (STRONG_OUTAGE_RE.test(answer ?? "") || STRONG_OUTAGE_RE.test(combined)) {
    return "outage";
  }
  if (DEGRADED_RE.test(answer ?? "") || DEGRADED_RE.test(combined)) {
    return "degraded";
  }
  return sources.length > 0 ? "ok" : "unknown";
}

export function buildDraftMessages({
  apartmentName,
  city,
  provider,
  verdict,
}: {
  apartmentName: string;
  city: string;
  provider: string;
  verdict: ProviderVerdict;
}): { de: string; en: string } {
  const isp = provider.trim() || "dem Internetanbieter";
  const ispEn = provider.trim() || "the internet provider";

  if (verdict === "outage") {
    return {
      de: `Hi! Wir haben gerade geprüft: Bei ${isp} gibt es aktuell eine gemeldete Störung im Raum ${city}. Ein Router-Neustart hilft hier leider nicht, der Anbieter arbeitet an der Behebung. Falls du dringend WLAN brauchst, können wir dir übergangsweise das Nachbar-WLAN freigeben – sag einfach kurz Bescheid.`,
      en: `Hi! We just checked and there is currently a reported ${ispEn} outage in ${city}. Restarting the router won't fix this one while the provider resolves it. If you urgently need Wi-Fi, we can share a neighbouring flat's Wi-Fi in the meantime — just let us know.`,
    };
  }

  if (verdict === "degraded") {
    return {
      de: `Hi! Es gibt aktuell vereinzelt gemeldete Einschränkungen bei ${isp} in ${city}. Könntest du bitte trotzdem kurz den Router in ${apartmentName} für 30 Sekunden vom Strom nehmen und wieder einstecken? Falls es danach noch instabil bleibt, kümmern wir uns direkt um eine Alternative.`,
      en: `Hi! There are some reported ${ispEn} service issues in ${city} right now. Could you still try unplugging the router in ${apartmentName} for 30 seconds and plugging it back in? If it stays unstable, let us know and we'll arrange an alternative right away.`,
    };
  }

  return {
    de: `Hi! Wir haben den Status von ${isp} in ${city} geprüft – aktuell ist keine Netzstörung im Gebiet gemeldet. Könntest du bitte kurz den Router in ${apartmentName} für 30 Sekunden vom Strom nehmen und wieder einstecken? Sag kurz Bescheid, ob das WLAN danach wieder stabil läuft.`,
    en: `Hi! We checked ${ispEn}'s status in ${city} and there are no reported area outages right now. Could you please unplug the router in ${apartmentName} for 30 seconds and plug it back in? Let us know if the Wi-Fi comes back online afterward.`,
  };
}
