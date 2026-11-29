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

function findWorktreeBackendProcess() {
  try {
    const output = execFileSync("ps", ["-eo", "pid=,ppid=,args="], { encoding: "utf8" });
    const dbNeedle = join(canonical(backendDir), ".convex/local/default/convex_local_backend.sqlite3");
    const rawDbNeedle = join(backendDir, ".convex/local/default/convex_local_backend.sqlite3");
    for (const line of output.split("\n")) {
      const match = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
      if (!match) continue;
      const [, pidStr, ppidStr, args] = match;
      if (!args.includes("convex-local-backend")) continue;
      if (!args.includes(dbNeedle) && !args.includes(rawDbNeedle)) continue;
      const portMatch = args.match(/--port\s+(\d+)/);
      return {
        pid: Number(pidStr),
        ppid: Number(ppidStr),
        port: portMatch ? Number(portMatch[1]) : undefined,
      };
    }
  } catch {
    // Ignore on platforms without `ps`.
  }
  return null;
}

async function stopOrphanedBackend(proc) {
  try {
    process.kill(proc.pid, "SIGTERM");
  } catch {
    return true;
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
  if (existingBackend.ppid === 1) {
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
