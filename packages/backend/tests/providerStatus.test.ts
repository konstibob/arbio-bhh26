import { describe, expect, test } from "bun:test";

import {
  buildDraftMessages,
  buildSearchQuery,
  classifyProviderResult,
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

  test("includes custom follow-up question in search query", () => {
    const q = buildSearchQuery({
      provider: "Telekom",
      city: "Berlin",
      question: "Glasfaser Neukölln Entstörzeit",
    });
    expect(q).toContain("Telekom");
    expect(q).toContain("Glasfaser Neukölln Entstörzeit");
  });

  test("classifies clear outage answers as outage", () => {
    const verdict = classifyProviderResult(
      "Aktuell ist eine Großstörung bei Vodafone in Berlin 12047 gemeldet.",
      [],
    );
    expect(verdict).toBe("outage");
  });

  test("classifies no-outage answers as ok", () => {
    const verdict = classifyProviderResult(
      "Laut Allestörungen gibt es aktuell keine Störungen bei Telekom in Berlin.",
      [{ title: "Telekom Status", url: "https://example.com", snippet: "Keine Störung gemeldet" }],
    );
    expect(verdict).toBe("ok");
  });

  test("builds German and English draft messages matching verdict", () => {
    const outageDraft = buildDraftMessages({
      apartmentName: "Kanalblick 1.2",
      city: "Berlin",
      provider: "Vodafone",
      verdict: "outage",
    });
    expect(outageDraft.de).toContain("Vodafone");
    expect(outageDraft.de).toContain("Nachbar-WLAN");
    expect(outageDraft.en).toContain("outage");

    const okDraft = buildDraftMessages({
      apartmentName: "Kanalblick 1.2",
      city: "Berlin",
      provider: "Vodafone",
      verdict: "ok",
    });
    expect(okDraft.de).toContain("30 Sekunden");
    expect(okDraft.en).toContain("30 seconds");
  });
});
