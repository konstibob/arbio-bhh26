import { describe, expect, test } from "bun:test";

import { appendTranscript, encodeWav, TARGET_SAMPLE_RATE } from "./voice-recorder";

describe("voice-recorder", () => {
  test("encodes a valid 16-bit mono RIFF WAV buffer", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodeWav(samples, TARGET_SAMPLE_RATE);
    const view = new DataView(wav);
    const bytes = new Uint8Array(wav);

    expect(wav.byteLength).toBe(44 + samples.length * 2);
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe("WAVE");
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(1); // Mono
    expect(view.getUint32(24, true)).toBe(TARGET_SAMPLE_RATE);
    expect(view.getUint16(34, true)).toBe(16); // 16-bit
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(50, true)).toBe(0x7fff);
    expect(view.getInt16(52, true)).toBe(-0x8000);
  });

  test("appends transcripts cleanly to existing composer text", () => {
    expect(appendTranscript("", "  Router neu gestartet. ")).toBe("Router neu gestartet.");
    expect(appendTranscript("Hallo,", "wir prüfen das WLAN.")).toBe("Hallo, wir prüfen das WLAN.");
    expect(appendTranscript("Hallo ", "Welt")).toBe("Hallo Welt");
  });
});
