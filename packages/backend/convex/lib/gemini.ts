/**
 * Schlanker Gemini-REST-Client für Convex' native V8-Runtime (kein "use node", kein externes SDK).
 */

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  error?: {
    message?: string;
  };
}

export interface GeminiJsonOptions {
  apiKey: string;
  systemInstruction: string;
  prompt: string;
  model?: string;
  temperature?: number;
  timeoutMs?: number;
}

/** Extrahiert ein JSON-Objekt auch dann, wenn das Modell Markdown-Fences oder Begleittext zurückgibt. */
export function parseGeminiJson<T>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Ruft Gemini mit JSON-Ausgabe auf und gibt das geparste Objekt zurück. */
export async function generateGeminiJson<T>({
  apiKey,
  systemInstruction,
  prompt,
  model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  temperature = 0.4,
  timeoutMs = 15_000,
}: GeminiJsonOptions): Promise<T> {
  const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const res = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        temperature,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API Fehler (${res.status}): ${errText.slice(0, 200) || res.statusText}`);
  }

  const data = (await res.json()) as GeminiGenerateResponse;
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  const parsed = parseGeminiJson<T>(text);
  if (!parsed) {
    throw new Error("Gemini lieferte kein gültiges JSON.");
  }
  return parsed;
}
