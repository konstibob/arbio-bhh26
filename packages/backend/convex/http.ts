import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { parseSensorPayload } from "./lib/sensorPayload";

const SENSOR_PREFIX = "/sensors/";
const MAX_BODY_BYTES = 256 * 1024;

/** Erlaubt die Testmessung direkt aus der Web-App. */
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS } });
}

function ingestKeyFrom(request: Request) {
  return new URL(request.url).pathname.slice(SENSOR_PREFIX.length).replace(/\/$/, "");
}

const unknownDevice = () => json(404, { ok: false, error: "Unbekanntes Gerät. Bitte die URL aus der Geräte-Seite verwenden." });

const http = httpRouter();

/**
 * Messungen empfangen. Content-Type ist egal, der Body muss JSON sein:
 * `{ "internetOk": true, "temperatureC": 21.4 }` oder eine Liste davon.
 */
http.route({
  pathPrefix: SENSOR_PREFIX,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const receivedAt = Date.now();
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json(413, { ok: false, error: "Body zu groß (max. 256 KB)" });

    let body: unknown;
    try {
      body = text.trim() ? JSON.parse(text) : {};
    } catch {
      return json(400, { ok: false, error: "Body ist kein gültiges JSON" });
    }
    const parsed = parseSensorPayload(body, receivedAt);
    if (!parsed.ok) return json(400, { ok: false, error: parsed.error });

    const result = await ctx.runMutation(internal.sensors.ingest, {
      ingestKey: ingestKeyFrom(request),
      receivedAt,
      readings: parsed.readings,
    });
    if (!result) return unknownDevice();
    const { offsetC, ...receipt } = result;
    const response = json(200, { ok: true, ...receipt });
    response.headers.set("X-Arbio-Temperature-Offset-C", String(offsetC));
    return response;
  }),
});

/** Im Browser öffnen, um zu prüfen, ob die URL stimmt. */
http.route({
  pathPrefix: SENSOR_PREFIX,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const sensor = await ctx.runQuery(internal.sensors.describe, { ingestKey: ingestKeyFrom(request) });
    if (!sensor) return unknownDevice();
    return json(200, { ok: true, ...sensor, hint: "Messungen per POST mit JSON-Body an diese URL senden." });
  }),
});

http.route({
  pathPrefix: SENSOR_PREFIX,
  method: "OPTIONS",
  handler: httpAction(async () => new Response(null, { status: 204, headers: CORS })),
});

// Only an already discovered ESP with the matching private key receives its write URL.
http.route({
  path: "/device/claim", method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get("Authorization") ?? "")?.[1];
    const hardwareId = req.headers.get("X-Arbio-Device") ?? "";
    if (!secret || !/^[0-9a-f]{12}$/.test(hardwareId)) return new Response(null, { status: 400 });
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
    const fingerprint = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
    const key = await ctx.runQuery(internal.sensors.claim, { hardwareId, fingerprint });
    return new Response(key, { status: key ? 200 : 404, headers: { "Cache-Control": "no-store" } });
  }),
});

http.route({
  path: "/device/probe", method: "GET",
  handler: httpAction(async () => new Response(new Uint8Array(32768), { headers: {
    "Content-Type": "application/octet-stream", "Cache-Control": "no-store", "X-Arbio-Probe": "wifi-v1",
  } })),
});

export default http;
