import { v } from "convex/values";

import { action } from "./_generated/server";
import { buildGradiumSttUrl, parseGradiumNdjson } from "./lib/speechHelpers";

export type TranscribeResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

/**
 * Transkribiert eine kurze Audioaufnahme (Standard: 24 kHz Mono-WAV) über die Gradium REST-STT-API.
 * Läuft in Convex' nativer V8-Runtime (lokal & in Prod ohne Node-Action).
 */
export const transcribe = action({
  args: {
    audio: v.bytes(),
    contentType: v.optional(v.string()),
    language: v.optional(v.string()),
  },
  handler: async (_ctx, args): Promise<TranscribeResult> => {
    const apiKey = process.env.GRADIUM_API_KEY?.trim();
    if (!apiKey) {
      return {
        ok: false,
        error: "GRADIUM_API_KEY ist in Convex nicht gesetzt.",
      };
    }

    if (args.audio.byteLength === 0) {
      return {
        ok: false,
        error: "Keine Audiodaten aufgenommen.",
      };
    }

    const url = buildGradiumSttUrl(process.env.GRADIUM_API_URL, args.language);

    try {
      const res = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: {
          "x-api-key": apiKey,
          "Content-Type": args.contentType?.trim() || "audio/wav",
        },
        body: args.audio,
      });

      const raw = await res.text();
      if (!res.ok) {
        return {
          ok: false,
          error: `Gradium API Fehler (${res.status}): ${raw.slice(0, 200) || res.statusText}`,
        };
      }

      const parsed = parseGradiumNdjson(raw);
      if (parsed.error && !parsed.text) {
        return { ok: false, error: parsed.error };
      }
      if (!parsed.text) {
        return {
          ok: false,
          error: "Keine Sprache erkannt. Bitte erneut versuchen.",
        };
      }

      return { ok: true, text: parsed.text };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Spracherkennung fehlgeschlagen.",
      };
    }
  },
});
