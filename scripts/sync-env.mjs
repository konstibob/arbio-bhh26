import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const FRONTEND_ENV = join(REPO_ROOT, "apps/web/.env");
const PORTS_FILE = join(REPO_ROOT, ".worktree-ports.json");
const BACKEND_DB_PATH = join(REPO_ROOT, "packages/backend/.convex/local/default/convex_local_backend.sqlite3");

const WORKTREE_PORT_START = 41000;
const WORKTREE_PORT_SLOTS = 900; // 41000..49990 in 10er-Schritten
const PORT_STRIDE = 10;

function canonicalPath(dir) {
  try {
    return realpathSync(dir);
  } catch {
    return dir;
  }
}

function isMainCheckout(dir) {
  try {
    return statSync(join(dir, ".git")).isDirectory();
  } catch {
    return false;
  }
}

function hashedBasePort(dir) {
  const digest = createHash("sha256").update(canonicalPath(dir)).digest();
  const slot = digest.readUInt32BE(0) % WORKTREE_PORT_SLOTS;
  return WORKTREE_PORT_START + slot * PORT_STRIDE;
}

/**
 * Deterministische Wunsch-Ports pro Worktree:
 * - In Conductor: CONDUCTOR_PORT (+0, +1, +2)
 * - Im Main-Repo: 3210 / 3211 / 3001
 * - In jedem Git-Worktree: stabiler Hash-Block in 41000..49990
 */
export function defaultPortsFor(dir = REPO_ROOT, env = process.env) {
  const conductorBase = Number(env.CONDUCTOR_PORT);
  if (Number.isInteger(conductorBase) && conductorBase > 0) {
    return { convex: conductorBase, convexSite: conductorBase + 1, web: conductorBase + 2 };
  }
  if (isMainCheckout(dir)) {
    return { convex: 3210, convexSite: 3211, web: 3001 };
  }
  const base = hashedBasePort(dir);
  return { convex: base, convexSite: base + 1, web: base + 2 };
}

function canBind(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", (err) => {
      if (err.code === "EADDRNOTAVAIL" || err.code === "EAFNOSUPPORT") {
        resolve(true);
      } else {
        resolve(false);
      }
    });
    const ipv6Only = host === "::" || host === "::1";
    server.listen({ port, host, exclusive: true, ipv6Only }, () => {
      server.close(() => resolve(true));
    });
  });
}

export async function isPortFree(port) {
  // Check wildcard AND loopback addresses sequentially. On macOS, binding
  // 127.0.0.1 succeeds even when another process (like convex-local-backend)
  // is already listening on 0.0.0.0:port.
  for (const host of ["0.0.0.0", "127.0.0.1", "::", "::1"]) {
    if (!(await canBind(port, host))) {
      return false;
    }
  }
  return true;
}

async function isTripleFree(candidate) {
  const checks = await Promise.all([
    isPortFree(candidate.convex),
    isPortFree(candidate.convexSite),
    isPortFree(candidate.web),
  ]);
  return checks.every(Boolean);
}

/**
 * Prüft die Wunsch-Ports und weicht bei Belegung automatisch auf den nächsten
 * freien 10er-Block aus, damit parallele Worktrees nie kollidieren.
 */
export async function resolveAvailablePorts(dir = REPO_ROOT, env = process.env) {
  const preferred = defaultPortsFor(dir, env);
  if (await isTripleFree(preferred)) {
    return { ...preferred, fallback: false };
  }

  const startSlot =
    preferred.convex >= WORKTREE_PORT_START &&
    preferred.convex < WORKTREE_PORT_START + WORKTREE_PORT_SLOTS * PORT_STRIDE
      ? Math.floor((preferred.convex - WORKTREE_PORT_START) / PORT_STRIDE) + 1
      : Math.floor((hashedBasePort(dir) - WORKTREE_PORT_START) / PORT_STRIDE);

  for (let i = 0; i < WORKTREE_PORT_SLOTS; i++) {
    const slot = (startSlot + i) % WORKTREE_PORT_SLOTS;
    const base = WORKTREE_PORT_START + slot * PORT_STRIDE;
    const candidate = { convex: base, convexSite: base + 1, web: base + 2 };
    if (await isTripleFree(candidate)) {
      return { ...candidate, fallback: true };
    }
  }

  throw new Error("Keine freien Ports für Convex und Vite gefunden.");
}

function isValidPorts(value) {
  return (
    value &&
    Number.isInteger(value.convex) &&
    Number.isInteger(value.convexSite) &&
    Number.isInteger(value.web)
  );
}

/**
 * Liest die zuletzt von `sync-env.mjs` ermittelten Ports dieses Worktrees
 * (oder berechnet die deterministischen Standard-Ports als Fallback).
 */
export function readWorktreePorts(dir = REPO_ROOT, env = process.env) {
  try {
    const parsed = JSON.parse(readFileSync(join(dir, ".worktree-ports.json"), "utf8"));
    if (isValidPorts(parsed)) {
      return { convex: parsed.convex, convexSite: parsed.convexSite, web: parsed.web };
    }
  } catch {
    // Noch nicht synchronisiert -> deterministische Ports nutzen.
  }
  return defaultPortsFor(dir, env);
}

export const ports = readWorktreePorts();

export function syncWebEnv(resolved = ports) {
  let existing = "";
  try {
    existing = readFileSync(FRONTEND_ENV, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const entry = `VITE_CONVEX_URL=http://127.0.0.1:${resolved.convex}`;
  const updated = /^VITE_CONVEX_URL=.*$/m.test(existing)
    ? existing.replace(/^VITE_CONVEX_URL=.*$/m, entry)
    : `${existing.trimEnd()}\n${entry}`.trimStart();

  writeFileSync(FRONTEND_ENV, `${updated.trimEnd()}\n`);
  writeFileSync(
    PORTS_FILE,
    `${JSON.stringify({ convex: resolved.convex, convexSite: resolved.convexSite, web: resolved.web }, null, 2)}\n`,
  );
}

function findRunningWorktreeBackendPorts() {
  try {
    const output = execFileSync("ps", ["-eo", "args="], { encoding: "utf8" });
    const canonicalDb = canonicalPath(BACKEND_DB_PATH);
    for (const line of output.split("\n")) {
      if (!line.includes("convex-local-backend")) continue;
      if (!line.includes(canonicalDb) && !line.includes(BACKEND_DB_PATH)) continue;
      const cloudMatch = line.match(/--port\s+(\d+)/);
      const siteMatch = line.match(/--site-proxy-port\s+(\d+)/);
      if (cloudMatch) {
        const convex = Number(cloudMatch[1]);
        const convexSite = siteMatch ? Number(siteMatch[1]) : convex + 1;
        return { convex, convexSite };
      }
    }
  } catch {
    // Ignore on platforms without `ps`.
  }
  return null;
}

if (process.argv[1] && canonicalPath(process.argv[1]) === canonicalPath(fileURLToPath(import.meta.url))) {
  const runningBackend = findRunningWorktreeBackendPorts();
  if (runningBackend) {
    const preferred = defaultPortsFor();
    const web = runningBackend.convex === preferred.convex ? preferred.web : runningBackend.convex + 2;
    const resolved = { ...runningBackend, web };
    syncWebEnv(resolved);
    console.log(`Convex läuft bereits: http://127.0.0.1:${resolved.convex} · Web: http://localhost:${resolved.web}`);
  } else {
    const resolved = await resolveAvailablePorts();
    syncWebEnv(resolved);
    const note = resolved.fallback ? " (automatisch auf freien Port ausgewichen)" : "";
    console.log(`Convex: http://127.0.0.1:${resolved.convex} · Web: http://localhost:${resolved.web}${note}`);
  }
}
