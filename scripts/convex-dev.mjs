import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isPortFree,
  readWorktreePorts,
  resolveAvailablePorts,
  syncWebEnv,
} from "./sync-env.mjs";

const backendDir = fileURLToPath(new URL("../packages/backend/", import.meta.url));
const localConfigPath = join(backendDir, ".convex/local/default/config.json");

function canonical(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function listProcesses() {
  const table = new Map();
  try {
    const output = execFileSync("ps", ["-eo", "pid=,ppid=,pgid=,args="], { encoding: "utf8" });
    for (const line of output.split("\n")) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/);
      if (!match) continue;
      const pid = Number(match[1]);
      table.set(pid, {
        pid,
        ppid: Number(match[2]),
        pgid: Number(match[3]),
        args: match[4],
      });
    }
  } catch {
    // Ignore on platforms without `ps`.
  }
  return table;
}

function isDevWrapperProcess(args) {
  return (
    args.includes("convex-local-backend") ||
    args.includes("convex-dev.mjs") ||
    args.includes("convex dev") ||
    args.includes("turbo") ||
    args.includes("bun run dev") ||
    args.includes("sync-env.mjs")
  );
}

function findWorktreeBackendProcess() {
  const table = listProcesses();
  const dbNeedle = join(canonical(backendDir), ".convex/local/default/convex_local_backend.sqlite3");
  const rawDbNeedle = join(backendDir, ".convex/local/default/convex_local_backend.sqlite3");

  for (const proc of table.values()) {
    if (!proc.args.includes("convex-local-backend")) continue;
    if (!proc.args.includes(dbNeedle) && !proc.args.includes(rawDbNeedle)) continue;

    // Prüfe die gesamte Elternkette: Wenn `turbo` oder `convex` selbst bei PID 1 hängt,
    // ist der gesamte Dev-Teilbaum verwaist (z. B. nach hartem Schließen eines Terminals).
    const orphanChain = [];
    let orphaned = false;
    let cur = proc;
    const seen = new Set();
    while (cur && cur.pid > 1 && !seen.has(cur.pid)) {
      seen.add(cur.pid);
      if (isDevWrapperProcess(cur.args)) orphanChain.push(cur);
      if (cur.ppid === 1) {
        orphaned = isDevWrapperProcess(cur.args);
        break;
      }
      cur = table.get(cur.ppid);
    }

    const portMatch = proc.args.match(/--port\s+(\d+)/);
    return {
      pid: proc.pid,
      ppid: proc.ppid,
      pgid: proc.pgid,
      port: portMatch ? Number(portMatch[1]) : undefined,
      orphaned,
      orphanChain,
    };
  }
  return null;
}

async function stopOrphanedBackend(proc) {
  const pgids = new Set(proc.orphanChain.map((p) => p.pgid).filter((g) => g > 1 && g !== process.pid));
  for (const pgid of pgids) {
    try {
      process.kill(-pgid, "SIGTERM");
    } catch {
      // Ignore if process group already exited.
    }
  }
  for (const p of proc.orphanChain) {
    try {
      process.kill(p.pid, "SIGTERM");
    } catch {
      // Ignore if already exited.
    }
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      process.kill(proc.pid, 0);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

/**
 * Convex CLI calls `ensureBackendStopped(config.ports.cloud)` BEFORE applying
 * `--local-cloud-port`. Because `CONVEX_AGENT_MODE=anonymous` uses the same
 * deployment name (`anonymous-agent`) in every worktree, a stale port in
 * `config.json` (e.g. 3210 from an earlier run) collides with another
 * worktree's running backend. Once we know THIS worktree's own backend isn't
 * running, we align `config.json` with the allocated worktree ports.
 */
function syncLocalConfigPorts(ports) {
  if (!existsSync(localConfigPath)) return;
  try {
    const config = JSON.parse(readFileSync(localConfigPath, "utf8"));
    if (config?.ports?.cloud === ports.convex && config?.ports?.site === ports.convexSite) {
      return;
    }
    config.ports = { ...config.ports, cloud: ports.convex, site: ports.convexSite };
    writeFileSync(localConfigPath, `${JSON.stringify(config)}\n`);
  } catch {
    // Let Convex CLI handle malformed configs itself.
  }
}

const existingBackend = findWorktreeBackendProcess();
if (existingBackend) {
  if (existingBackend.orphaned) {
    const stopped = await stopOrphanedBackend(existingBackend);
    if (!stopped) {
      console.error(
        `Verwaistes Convex-Backend dieses Worktrees (PID ${existingBackend.pid}) ließ sich nicht beenden.`,
      );
      process.exit(1);
    }
  } else {
    const portInfo = existingBackend.port ? ` auf Port ${existingBackend.port}` : "";
    console.error(
      `In diesem Worktree läuft bereits ein Convex-Backend${portInfo} (PID ${existingBackend.pid}). ` +
        `Bitte beende den laufenden dev-Prozess in diesem Worktree zuerst.`,
    );
    process.exit(1);
  }
}

// Local Convex backend without an account. Its data lives in
// packages/backend/.convex/, so every worktree has its own database.
let ports = readWorktreePorts();
if (!(await isPortFree(ports.convex)) || !(await isPortFree(ports.convexSite))) {
  const resolved = await resolveAvailablePorts();
  syncWebEnv(resolved);
  ports = resolved;
}

syncLocalConfigPorts(ports);

const child = spawn(
  process.execPath,
  [
    "--bun", "run", "convex", "dev",
    "--local-cloud-port", String(ports.convex),
    "--local-site-port", String(ports.convexSite),
    ...process.argv.slice(2),
  ],
  { cwd: backendDir, stdio: "inherit", env: { ...process.env, CONVEX_AGENT_MODE: "anonymous" } },
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (!child.killed) child.kill(signal);
  });
}

child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
