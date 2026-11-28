import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";

const backendEnv = new URL("../packages/backend/.env.local", import.meta.url);
const frontendEnv = new URL("../apps/web/.env", import.meta.url);
const { CONVEX_URL } = parseEnv(readFileSync(backendEnv, "utf8"));

if (!CONVEX_URL) {
  throw new Error("Run Convex setup first: packages/backend/.env.local needs CONVEX_URL.");
}

let existing = "";
try {
  existing = readFileSync(frontendEnv, "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const entry = `VITE_CONVEX_URL=${CONVEX_URL}`;
const updated = /^VITE_CONVEX_URL=.*$/m.test(existing)
  ? existing.replace(/^VITE_CONVEX_URL=.*$/m, entry)
  : `${existing.trimEnd()}\n${entry}`.trimStart();

writeFileSync(frontendEnv, `${updated.trimEnd()}\n`);
console.log("Synced the Convex client URL to apps/web/.env.");
