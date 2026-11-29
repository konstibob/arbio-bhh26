export type ProviderVerdict = "outage" | "degraded" | "ok" | "unknown";

export interface ProviderSource {
  title: string;
  url: string;
  snippet: string;
  publishedDate?: string;
}

const PROVIDERS_BY_CITY: Record<string, string[]> = {
  Berlin: ["Telekom", "Vodafone", "PYUR", "O2"],
  Wien: ["Magenta", "A1", "Drei"],
};

/** Deterministischer, gemischter Provider pro Apartment (Kanalblick bleibt bei Vodafone). */
export function defaultProviderForUnit(city: string, key: string): string {
  if (/kanalblick|kws|kbl/i.test(key)) return "Vodafone";
  const pool = PROVIDERS_BY_CITY[city] ?? PROVIDERS_BY_CITY.Berlin;
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return pool[hash % pool.length]!;
}

const NO_OUTAGE_RE =
  /\b(keine\s+(?:[\p{L}\d]+[\s-]+){0,4}(?:störung(?:en)?|großstörung(?:en)?|probleme|ausfall|ausfälle|beeinträchtigung(?:en)?)|alles funktioniert|normalbetrieb|nicht gestört|no\s+(?:[\p{L}\d]+[\s-]+){0,4}(?:outages?|problems?|issues?|disruptions?)|do(?:es)? not (?:contain|report|indicate|show) (?:any )?(?:information about |evidence of )?(?:a |an )?(?:current |active )?outage|all systems operational|operating normally|normal service)\b/iu;

const CONFIRMED_OUTAGE_RE =
  /\b(großstörung|flächige störung|bestätigte störung|major outage|widespread outage|confirmed outage|active fiber outage|massive outage|aktuell(?:e|en)? (?:groß)?störung(?:en)? (?:in|im|für)|totalausfall (?:in|im|für))\b/iu;

const ISOLATED_OR_DEGRADED_RE =
  /\b(vereinzelt|einzelne meldungen|isolated reports?|minor|einige störungsmeldungen|beeinträchtigung|wartung|maintenance|störungssignale|disturbance signals?|reports? from)\b/iu;

function normalizeText(input: string): string {
  return input
    .replace(/[\u00a0\u202f\u2009\u2007]/g, " ")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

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
    return `${cleanProvider} ${location} ${custom} Störung heute`.replace(/\s+/g, " ").trim();
  }
  return `Gibt es heute eine aktuelle ${cleanProvider} Internet Großstörung in ${location}`.replace(/\s+/g, " ").trim();
}

/**
 * Bewertet nur die synthetisierte Tavily-Antwort (nicht rohe Tracker-Seitentitel,
 * die fast immer das Wort „Störung“ oder „Totalausfall“ im Template tragen).
 */
export function classifyProviderResult(answer: string | undefined, sources: ProviderSource[]): ProviderVerdict {
  const text = normalizeText(answer ?? "");
  if (!text) return sources.length > 0 ? "unknown" : "unknown";

  if (NO_OUTAGE_RE.test(text)) {
    return ISOLATED_OR_DEGRADED_RE.test(text) ? "degraded" : "ok";
  }
  if (CONFIRMED_OUTAGE_RE.test(text) && !/\b(other areas|andere orte|nicht betroffen|keine daten)\b/iu.test(text)) {
    return "outage";
  }
  if (ISOLATED_OR_DEGRADED_RE.test(text)) {
    return "degraded";
  }
  return "ok";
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
