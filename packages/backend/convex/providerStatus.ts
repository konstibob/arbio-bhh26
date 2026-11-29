import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { generateGeminiJson } from "./lib/gemini";
import {
  buildDraftMessages,
  buildSearchQuery,
  classifyProviderResult,
  type ProviderSource,
  type ProviderVerdict,
} from "./lib/providerStatusHelpers";

const verdictValidator = v.union(
  v.literal("outage"),
  v.literal("degraded"),
  v.literal("ok"),
  v.literal("unknown"),
);

const sourceValidator = v.object({
  title: v.string(),
  url: v.string(),
  snippet: v.string(),
  publishedDate: v.optional(v.string()),
});

interface TavilySearchResponse {
  answer?: string;
  results?: Array<{
    title?: string;
    url: string;
    content?: string;
    published_date?: string;
  }>;
}

export const listByUnit = query({
  args: { unitExternalId: v.string() },
  handler: async (ctx, { unitExternalId }) => {
    return await ctx.db
      .query("providerChecks")
      .withIndex("by_unit_started", (q) => q.eq("unitExternalId", unitExternalId))
      .order("desc")
      .take(6);
  },
});

export const startCheck = internalMutation({
  args: {
    unitExternalId: v.string(),
    apartmentName: v.string(),
    city: v.string(),
    address: v.optional(v.string()),
    provider: v.string(),
    initialStepLabel: v.string(),
    initialStepDetail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    return await ctx.db.insert("providerChecks", {
      unitExternalId: args.unitExternalId,
      apartmentName: args.apartmentName,
      city: args.city,
      address: args.address,
      provider: args.provider,
      status: "running",
      steps: [{ at: now, label: args.initialStepLabel, detail: args.initialStepDetail }],
      sources: [],
      startedAt: now,
    });
  },
});

export const appendStep = internalMutation({
  args: {
    checkId: v.id("providerChecks"),
    label: v.string(),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, { checkId, label, detail }) => {
    const doc = await ctx.db.get(checkId);
    if (!doc) return;
    await ctx.db.patch(checkId, {
      steps: [...doc.steps, { at: Date.now(), label, detail }],
    });
  },
});

export const finishCheck = internalMutation({
  args: {
    checkId: v.id("providerChecks"),
    verdict: verdictValidator,
    summary: v.string(),
    summaryEn: v.optional(v.string()),
    draftMessageDe: v.string(),
    draftMessageEn: v.string(),
    generatedBy: v.optional(v.union(v.literal("gemini"), v.literal("fallback"))),
    sources: v.array(sourceValidator),
    finalStepLabel: v.string(),
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.checkId);
    if (!doc || doc.status !== "running") return;
    const now = Date.now();
    await ctx.db.patch(args.checkId, {
      status: "done",
      verdict: args.verdict,
      summary: args.summary,
      summaryEn: args.summaryEn,
      draftMessageDe: args.draftMessageDe,
      draftMessageEn: args.draftMessageEn,
      generatedBy: args.generatedBy,
      sources: args.sources,
      steps: [...doc.steps, { at: now, label: args.finalStepLabel }],
      finishedAt: now,
    });
  },
});

export const cancelCheck = mutation({
  args: { checkId: v.id("providerChecks") },
  handler: async (ctx, { checkId }) => {
    const doc = await ctx.db.get(checkId);
    if (!doc || doc.status !== "running") return;
    const now = Date.now();
    await ctx.db.patch(checkId, {
      status: "error",
      error: "Abgebrochen",
      steps: [...doc.steps, { at: now, label: "Abgebrochen" }],
      finishedAt: now,
    });
  },
});

export const failCheck = internalMutation({
  args: {
    checkId: v.id("providerChecks"),
    error: v.string(),
  },
  handler: async (ctx, { checkId, error }) => {
    const doc = await ctx.db.get(checkId);
    if (!doc) return;
    const now = Date.now();
    await ctx.db.patch(checkId, {
      status: "error",
      error,
      steps: [...doc.steps, { at: now, label: "Recherche fehlgeschlagen", detail: error }],
      finishedAt: now,
    });
  },
});

interface GeminiProviderDraft {
  verdict?: string;
  summaryDe?: string;
  summaryEn?: string;
  draftMessageDe?: string;
  draftMessageEn?: string;
}

const VALID_VERDICTS = new Set<ProviderVerdict>(["outage", "degraded", "ok", "unknown"]);

function isValidVerdict(value: unknown): value is ProviderVerdict {
  return typeof value === "string" && VALID_VERDICTS.has(value as ProviderVerdict);
}

/** Läuft in Convex' nativer V8-Runtime (kein "use node" nötig – funktioniert lokal & in Prod). */
export const check = action({
  args: {
    unitExternalId: v.string(),
    apartmentName: v.string(),
    city: v.string(),
    address: v.optional(v.string()),
    provider: v.string(),
    occupancy: v.optional(v.string()),
    wlanStatus: v.optional(v.string()),
    guestName: v.optional(v.string()),
    guestChannel: v.optional(v.string()),
    guestStay: v.optional(v.string()),
    guestWorksFromFlat: v.optional(v.boolean()),
    ticketTitle: v.optional(v.string()),
    recentGuestMessages: v.optional(
      v.array(
        v.object({
          from: v.string(),
          body: v.string(),
        }),
      ),
    ),
  },
  handler: async (ctx, args): Promise<{ checkId: Id<"providerChecks"> }> => {
    const provider = args.provider.trim() || (args.city === "Wien" ? "Magenta" : "Vodafone");
    const locationLabel = [args.city, args.address].filter(Boolean).join(" · ");

    const checkId = await ctx.runMutation(internal.providerStatus.startCheck, {
      unitExternalId: args.unitExternalId,
      apartmentName: args.apartmentName,
      city: args.city,
      address: args.address,
      provider,
      initialStepLabel: `Kontext geladen (${provider} · ${args.city})`,
      initialStepDetail: locationLabel,
    });

    const apiKey = process.env.TAVILY_API_KEY;
    if (!apiKey) {
      await ctx.runMutation(internal.providerStatus.failCheck, {
        checkId,
        error: "TAVILY_API_KEY ist in Convex nicht gesetzt.",
      });
      return { checkId };
    }

    try {
      const query = buildSearchQuery({
        provider,
        city: args.city,
        address: args.address,
      });

      await ctx.runMutation(internal.providerStatus.appendStep, {
        checkId,
        label: "Durchsuche aktuelle Störungsmeldungen & Statusseiten (Tavily)…",
        detail: query,
      });

      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query,
          search_depth: "advanced",
          include_answer: "advanced",
          time_range: "day",
          max_results: 5,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Tavily API Fehler (${res.status}): ${errText.slice(0, 200) || res.statusText}`);
      }

      const data = (await res.json()) as TavilySearchResponse;

      const sources: ProviderSource[] = (data.results ?? []).slice(0, 5).map((r) => ({
        title: r.title || r.url,
        url: r.url,
        snippet: (r.content || "").replace(/\s+/g, " ").trim().slice(0, 260),
        publishedDate: r.published_date || undefined,
      }));

      let verdict: ProviderVerdict = classifyProviderResult(data.answer, sources);
      let summary =
        data.answer?.trim() ||
        (verdict === "outage"
          ? `Aktuelle Hinweise auf eine ${provider}-Störung in ${args.city}.`
          : verdict === "degraded"
            ? `Es gibt Hinweise auf mögliche Beeinträchtigungen bei ${provider} in ${args.city}.`
            : `Keine aktuelle Großstörung für ${provider} in ${args.city} in den gefundenen Quellen.`);
      let summaryEn: string | undefined;
      let drafts = buildDraftMessages({
        apartmentName: args.apartmentName,
        city: args.city,
        provider,
        verdict,
      });
      let generatedBy: "gemini" | "fallback" = "fallback";

      const geminiApiKey = process.env.GEMINI_API_KEY?.trim();
      if (geminiApiKey) {
        await ctx.runMutation(internal.providerStatus.appendStep, {
          checkId,
          label: `${sources.length} ${sources.length === 1 ? "Quelle" : "Quellen"} gefunden – Gemini schreibt Gästenachricht…`,
        });

        try {
          const guestHistory =
            args.recentGuestMessages && args.recentGuestMessages.length > 0
              ? args.recentGuestMessages
                  .slice(-6)
                  .map((m) => `- ${m.from}: ${m.body}`)
                  .join("\n")
              : "Keine bisherigen Nachrichten.";

          const sourcesText =
            sources.length > 0
              ? sources.map((s, i) => `${i + 1}. ${s.title}: ${s.snippet}`).join("\n")
              : "Keine Quellen.";

          const prompt = [
            `Apartment: ${args.apartmentName} (${locationLabel})`,
            `Internetanbieter: ${provider}`,
            `Belegung: ${args.occupancy ?? "unbekannt"}`,
            `Aktueller WLAN-Sensorstatus: ${args.wlanStatus ?? "unbekannt"}`,
            `Gast: ${args.guestName ?? "unbekannt"}${args.guestChannel ? ` über ${args.guestChannel}` : ""}${args.guestStay ? ` (Aufenthalt: ${args.guestStay})` : ""}`,
            `Gast arbeitet aus der Wohnung / Business-Aufenthalt: ${args.guestWorksFromFlat ? "ja" : "nein/unbekannt"}`,
            `Offenes Ticket: ${args.ticketTitle ?? "keins"}`,
            `Bisheriger Chatverlauf mit dem Gast:\n${guestHistory}`,
            `Tavily-Recherche-Ergebnis:\n${data.answer?.trim() || "(keine direkte Antwort)"}`,
            `Gefundene Quellen:\n${sourcesText}`,
            `Vorläufige Einschätzung: ${verdict}`,
          ].join("\n\n");

          const geminiResult = await generateGeminiJson<GeminiProviderDraft>({
            apiKey: geminiApiKey,
            systemInstruction:
              "Du bist der Guest-Communication-Assistent von Arbio (Serviced Apartments in Berlin & Wien). " +
              "Bewerte zuerst knapp den Provider-Status anhand der Tavily-Recherche und formuliere dann eine sofort absendbare, herzliche, professionelle Nachricht an den Gast auf Deutsch und Englisch. " +
              "WICHTIG:\n" +
              "- Keine Platzhalter wie [Name] oder [Uhrzeit] verwenden – der Text muss mit einem Klick direkt verschickt werden können.\n" +
              "- Wenn ein Gastname bekannt ist, sprich den Gast natürlich mit Vornamen an (z. B. 'Hi Anna,').\n" +
              "- Berücksichtige den bisherigen Chatverlauf: Wiederhole keinen Router-Neustart, wenn der Gast ihn schon gemacht hat, und gehe auf konkrete Anliegen (z. B. Video-Call, Café-Frage, ausgesteckter Sensor) ein.\n" +
              "- Bei 'outage': klar sagen, dass eine gemeldete Provider-Störung im Gebiet vorliegt, ein Router-Neustart nicht hilft, und pragmatisch helfen (z. B. Nachbar-WLAN / Alternative).\n" +
              "- Bei 'ok': beruhigen, dass keine Großstörung beim Anbieter vorliegt, und den passenden nächsten Schritt nennen.\n" +
              "- Halte die Gästenachricht kurz (2–4 Sätze), menschlich und lösungsorientiert.\n" +
              "Antworte ausschließlich als JSON-Objekt mit genau den Feldern: " +
              '{"verdict":"outage"|"degraded"|"ok"|"unknown","summaryDe":"...","summaryEn":"...","draftMessageDe":"...","draftMessageEn":"..."}',
            prompt,
          });

          if (isValidVerdict(geminiResult.verdict)) {
            verdict = geminiResult.verdict;
          }
          if (geminiResult.summaryDe?.trim()) {
            summary = geminiResult.summaryDe.trim();
          }
          if (geminiResult.summaryEn?.trim()) {
            summaryEn = geminiResult.summaryEn.trim();
          }
          if (geminiResult.draftMessageDe?.trim() && geminiResult.draftMessageEn?.trim()) {
            drafts = {
              de: geminiResult.draftMessageDe.trim(),
              en: geminiResult.draftMessageEn.trim(),
            };
            generatedBy = "gemini";
          }
        } catch {
          // Graceful Fallback auf deterministische Bewertung & Templates, falls Gemini nicht erreichbar ist.
        }
      } else {
        await ctx.runMutation(internal.providerStatus.appendStep, {
          checkId,
          label: `${sources.length} ${sources.length === 1 ? "Quelle" : "Quellen"} gefunden – werte Status & Nachrichtenvorschlag aus…`,
        });
      }

      const finalStepLabel =
        verdict === "outage"
          ? "Fertig: Provider-Störung wahrscheinlich"
          : verdict === "degraded"
            ? "Fertig: Mögliche Beeinträchtigung gefunden"
            : "Fertig: Keine Großstörung gemeldet";

      await ctx.runMutation(internal.providerStatus.finishCheck, {
        checkId,
        verdict,
        summary,
        summaryEn,
        draftMessageDe: drafts.de,
        draftMessageEn: drafts.en,
        generatedBy,
        sources,
        finalStepLabel,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await ctx.runMutation(internal.providerStatus.failCheck, {
        checkId,
        error: message,
      });
    }

    return { checkId };
  },
});
