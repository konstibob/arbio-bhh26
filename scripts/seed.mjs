import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const clearOnly = args[0] === "--clear";
if (clearOnly) args.shift();
if (args.includes("--help") || args.includes("-h")) {
  console.log("bun run seed         Demo-Daten löschen und vollständig neu aufbauen");
  console.log("bun run seed:clear   Nur die Demo-Daten löschen");
  console.log("Beide Befehle synchronisieren vorher den aktuellen Convex-Code.");
  process.exit(0);
}

const backendDir = fileURLToPath(new URL("../packages/backend/", import.meta.url));
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function convex(cliArgs) {
  return new Promise((resolve, reject) => {
    // The installed CLI and its environment belong to the backend package.
    const child = spawn(process.execPath, ["run", "convex", ...cliArgs], {
      cwd: backendDir,
      env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" },
      stdio: ["inherit", "pipe", "inherit"],
    });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      if (code !== 0) return reject(new Error(`Convex-Aufruf fehlgeschlagen (${signal ?? code}).`));
      try { resolve(JSON.parse(output)); } catch { reject(new Error("Ungültige Convex-Antwort.")); }
    });
  });
}

console.log(clearOnly
  ? "[Seed] Aktualisiere Backend und lösche die Demo-Daten …"
  : "[Seed] Aktualisiere Backend und ersetze vorhandene Demo-Daten …");
const startedAt = Date.now();
const heartbeat = setInterval(() => {
  console.log(`[Seed] Läuft seit ${Math.round((Date.now() - startedAt) / 1000)} s …`);
}, 10_000);

try {
  // Start is idempotent for this request ID. Only this short request pushes code.
  // The worker keeps running if the terminal disconnects; polling is read-only.
  const requestId = randomUUID();
  const startArgs = ["run", "--push", "seed:start", JSON.stringify({ requestId, clearOnly }), ...args];
  let jobId;
  for (let attempt = 0; ; attempt++) {
    try { jobId = await convex(startArgs); break; }
    catch (error) {
      if (attempt >= 2) throw error;
      console.log("[Seed] Start-Antwort fehlt; frage denselben Auftrag erneut an …");
      await delay(1000);
    }
  }
  let lastProgress;
  let failures = 0;
  for (;;) {
    let state;
    try {
      state = await convex(["run", "seed:status", JSON.stringify({ jobId }), ...args]);
      failures = 0;
    } catch (error) {
      if (++failures >= 5) throw error;
      console.log("[Seed] Status vorübergehend nicht erreichbar; frage erneut ab …");
      await delay(2000);
      continue;
    }
    if (state.status === "failed") throw new Error(state.error);
    if (state.status === "done") {
      if (clearOnly) console.log("[Seed] Demo-Daten gelöscht.");
      else console.log(`[Seed] Fertig: ${state.result.devices} Geräte, ${state.result.measurements} Messwerte und Demo-Ticket neu angelegt.`);
      break;
    }
    if (state.progress && state.progress !== lastProgress) {
      console.log(`[Seed] ${state.progress}`);
      lastProgress = state.progress;
    }
    if (Date.now() - startedAt > 20 * 60_000) throw new Error("Zeitlimit für die Statusabfrage erreicht.");
    await delay(1000);
  }
} catch (error) {
  console.error(`[Seed] ${error.message} Mit bun run seed kann der Neuaufbau erneut gestartet werden.`);
  process.exitCode = 1;
} finally {
  clearInterval(heartbeat);
}
