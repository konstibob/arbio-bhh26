import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readWorktreePorts } from "./sync-env.mjs";

// Local Convex backend without an account. Its data lives in
// packages/backend/.convex/, so every worktree has its own database.
const ports = readWorktreePorts();
const backendDir = fileURLToPath(new URL("../packages/backend/", import.meta.url));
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
