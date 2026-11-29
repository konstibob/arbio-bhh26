import { describe, expect, test } from "bun:test";

import {
  buildGradiumSttUrl,
  DEFAULT_GRADIUM_BASE_URL,
  parseGradiumNdjson,
} from "../convex/lib/speechHelpers";

describe("speechHelpers", () => {
  test("builds Gradium STT URL with default base and optional language", () => {
    expect(buildGradiumSttUrl()).toBe(`${DEFAULT_GRADIUM_BASE_URL}/api/post/speech/asr`);

    const withLang = new URL(buildGradiumSttUrl("https://eu.api.gradium.ai/", "de"));
    expect(withLang.origin).toBe("https://eu.api.gradium.ai");
    expect(withLang.pathname).toBe("/api/post/speech/asr");
    expect(withLang.searchParams.get("json_config")).toBe('{"language":"de"}');
  });

  test("concatenates Gradium NDJSON text chunks cleanly", () => {
    const ndjson = [
      '{"type":"ready","request_id":"req-1"}',
      '{"type":"text","text":"Hallo","end_text":false}',
      '{"type":"text","text":" zusammen,","end_text":false}',
      '{"type":"text","text":"das WLAN","end_text":false}',
      '{"type":"text","text":"läuft wieder.","end_text":true}',
      '{"type":"end_of_stream"}',
    ].join("\n");

    expect(parseGradiumNdjson(ndjson)).toEqual({
      text: "Hallo zusammen, das WLAN läuft wieder.",
    });
  });

  test("surfaces Gradium error frames and ignores non-JSON lines", () => {
    const ndjson = [
      "not-json",
      '{"type":"error","message":"Invalid API key"}',
    ].join("\n");

    expect(parseGradiumNdjson(ndjson)).toEqual({
      text: "",
      error: "Invalid API key",
    });
  });

  test("handles plain JSON fallback with text property", () => {
    expect(parseGradiumNdjson('{"text":"Techniker ist unterwegs."}')).toEqual({
      text: "Techniker ist unterwegs.",
    });
  });
});
