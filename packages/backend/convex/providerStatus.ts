import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, mutation, query } from "./_generated/server";
import {
  buildDraftMessages,
  buildSearchQuery,
  classifyProviderResult,
  type ProviderSource,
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
    draftMessageDe: v.string(),
    draftMessageEn: v.string(),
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
      draftMessageDe: args.draftMessageDe,
      draftMessageEn: args.draftMessageEn,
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

/** Läuft in Convex' nativer V8-Runtime (kein "use node" nötig – funktioniert lokal & in Prod). */
export const check = action({
  args: {
    unitExternalId: v.string(),
    apartmentName: v.string(),
    city: v.string(),
    address: v.optional(v.string()),
    provider: v.string(),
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

      await ctx.runMutation(internal.providerStatus.appendStep, {
        checkId,
        label: `${sources.length} ${sources.length === 1 ? "Quelle" : "Quellen"} gefunden – werte Status & Nachrichtenvorschlag aus…`,
      });

      const verdict = classifyProviderResult(data.answer, sources);
      const summary =
        data.answer?.trim() ||
        (verdict === "outage"
          ? `Aktuelle Hinweise auf eine ${provider}-Störung in ${args.city}.`
          : verdict === "degraded"
            ? `Es gibt Hinweise auf mögliche Beeinträchtigungen bei ${provider} in ${args.city}.`
            : `Keine aktuelle Großstörung für ${provider} in ${args.city} in den gefundenen Quellen.`);

      const drafts = buildDraftMessages({
        apartmentName: args.apartmentName,
        city: args.city,
        provider,
        verdict,
      });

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
        draftMessageDe: drafts.de,
        draftMessageEn: drafts.en,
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
