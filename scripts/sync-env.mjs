import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Each worktree runs its own local Convex backend. Conductor gives every workspace
// ten ports starting at CONDUCTOR_PORT; outside Conductor the Convex/Vite defaults apply.
const base = Number(process.env.CONDUCTOR_PORT) || null;
export const ports = base
  ? { convex: base, convexSite: base + 1, web: base + 2 }
  : { convex: 3210, convexSite: 3211, web: 3001 };

const frontendEnv = new URL("../apps/web/.env", import.meta.url);

export function syncWebEnv() {
  let existing = "";
  try {
    existing = readFileSync(frontendEnv, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const entry = `VITE_CONVEX_URL=http://127.0.0.1:${ports.convex}`;
  const updated = /^VITE_CONVEX_URL=.*$/m.test(existing)
    ? existing.replace(/^VITE_CONVEX_URL=.*$/m, entry)
    : `${existing.trimEnd()}\n${entry}`.trimStart();

  writeFileSync(frontendEnv, `${updated.trimEnd()}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  syncWebEnv();
  console.log(`Convex: http://127.0.0.1:${ports.convex} · Web: http://localhost:${ports.web}`);
}
