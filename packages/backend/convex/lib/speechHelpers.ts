export const DEFAULT_GRADIUM_BASE_URL = "https://api.gradium.ai";

export interface ParsedGradiumTranscript {
  text: string;
  error?: string;
}

/**
 * Baut die Gradium REST-STT-URL (`POST /api/post/speech/asr`) inkl. optionaler `json_config`.
 */
export function buildGradiumSttUrl(baseUrl?: string, language?: string): string {
  const base = (baseUrl?.trim() || DEFAULT_GRADIUM_BASE_URL).replace(/\/+$/, "");
  const url = new URL(`${base}/api/post/speech/asr`);
  const lang = language?.trim();
  if (lang) {
    url.searchParams.set("json_config", JSON.stringify({ language: lang }));
  }
  return url.toString();
}

/**
 * Parst die `application/x-ndjson`-Antwort von Gradium (`POST /api/post/speech/asr`)
 * und setzt alle `type: "text"`-Segmente sauber zusammen.
 */
export function parseGradiumNdjson(raw: string): ParsedGradiumTranscript {
  let text = "";
  let error: string | undefined;

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }

    if (parsed.type === "error") {
      const msg =
        (typeof parsed.message === "string" && parsed.message.trim()) ||
        (typeof parsed.error === "string" && parsed.error.trim()) ||
        "Gradium STT Fehler";
      error = msg;
      continue;
    }

    const chunk =
      (parsed.type === "text" || parsed.type === undefined) && typeof parsed.text === "string"
        ? parsed.text
        : "";

    if (!chunk) continue;

    if (!text) {
      text = chunk;
    } else if (
      text.endsWith(" ") ||
      chunk.startsWith(" ") ||
      /^[.,!?;:)\]}]/.test(chunk)
    ) {
      text += chunk;
    } else {
      text += ` ${chunk}`;
    }
  }

  return {
    text: text.replace(/\s+/g, " ").trim(),
    ...(error ? { error } : {}),
  };
}
