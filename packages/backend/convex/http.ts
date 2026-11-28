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
    return json(200, { ok: true, ...result });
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

export default http;
