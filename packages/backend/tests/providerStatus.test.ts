import { describe, expect, test } from "bun:test";

import { parseGeminiJson } from "../convex/lib/gemini";
import {
  buildDraftMessages,
  buildSearchQuery,
  classifyProviderResult,
  defaultProviderForUnit,
} from "../convex/lib/providerStatusHelpers";

describe("providerStatusHelpers", () => {
  test("builds a localized outage search query with postal code", () => {
    const q = buildSearchQuery({
      provider: "Vodafone",
      city: "Berlin",
      address: "Am Kanalbogen 7, 12047 Berlin",
    });
    expect(q).toContain("Vodafone");
    expect(q).toContain("12047");
    expect(q).toContain("Berlin");
  });

  test("does not falsely flag outage from raw tracker snippet templates", () => {
    const verdict = classifyProviderResult(
      "The sources do not report any current outage for Vodafone in Berlin.",
      [{ title: "Vodafone Totalausfall?", url: "https://example.com", snippet: "Totalausfall melden" }],
    );
    expect(verdict).toBe("ok");
  });

  test("does not falsely flag outage when German answer negates Großstörung with unicode spaces/hyphens", () => {
    const verdict = classifyProviderResult(
      "Laut der Downdetector‑Seite zu Vodafone gibt es derzeit\u202fkeine gemeldeten Probleme\u202fmit dem Dienst, also wird keine aktuelle Vodafone‑Internet‑Großstörung in Berlin‑Postleitzahl\u202f12047 angezeigt.",
      [],
    );
    expect(verdict).toBe("ok");
  });

  test("classifies isolated user reports as degraded instead of full outage", () => {
    const verdict = classifyProviderResult(
      "There are a few isolated reports from Berlin over the last hours, no widespread issue.",
      [],
    );
    expect(verdict).toBe("degraded");
  });

  test("classifies confirmed widespread outage as outage", () => {
    const verdict = classifyProviderResult(
      "Es liegt eine bestätigte Großstörung bei Vodafone in Berlin vor.",
      [],
    );
    expect(verdict).toBe("outage");
  });

  test("assigns varied providers across apartments in Berlin and Wien", () => {
    const berlinProviders = new Set(
      ["unit-1", "unit-2", "unit-3", "unit-4", "unit-5", "unit-6"].map((k) => defaultProviderForUnit("Berlin", k)),
    );
    const wienProviders = new Set(
      ["unit-a", "unit-b", "unit-c", "unit-d"].map((k) => defaultProviderForUnit("Wien", k)),
    );
    expect(berlinProviders.size).toBeGreaterThan(1);
    expect(wienProviders.size).toBeGreaterThan(1);
    expect(defaultProviderForUnit("Berlin", "Kanalblick 1.2")).toBe("Vodafone");
  });

  test("builds German and English draft messages matching verdict", () => {
    const outageDraft = buildDraftMessages({
      apartmentName: "Kanalblick 1.2",
      city: "Berlin",
      provider: "Vodafone",
      verdict: "outage",
    });
    expect(outageDraft.de).toContain("Vodafone");
    expect(outageDraft.en).toContain("outage");
  });
});

describe("parseGeminiJson", () => {
  test("parses plain JSON and fenced JSON blocks", () => {
    const plain = parseGeminiJson<{ verdict: string }>('{"verdict":"ok"}');
    expect(plain).toEqual({ verdict: "ok" });

    const fenced = parseGeminiJson<{ draftMessageDe: string }>(
      '```json\n{"draftMessageDe":"Hi Anna, alles gut!"}\n```',
    );
    expect(fenced?.draftMessageDe).toBe("Hi Anna, alles gut!");
  });

  test("returns null for invalid JSON", () => {
    expect(parseGeminiJson("not json at all")).toBeNull();
  });
});
