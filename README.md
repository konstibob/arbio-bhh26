# my-better-t-app

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines React, TanStack Router, Convex, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Router** - File-based routing with full type safety
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **Shared UI package** - shadcn/ui primitives live in `packages/ui`
- **Convex** - Reactive backend-as-a-service platform
- **Authentication** - Not configured yet; Clerk can be added when needed
- **Turborepo** - Optimized monorepo build system

## Getting Started

First, install the dependencies:

```bash
bun install
```

## Convex Setup

This project uses Convex as a backend. You'll need to set up Convex before running the app:

```bash
bun run dev:setup
```

Follow the prompts to create a new Convex project and connect it to your application.

`bun run dev:setup` also copies the Convex client URL from `packages/backend/.env.local` to `apps/web/.env`. To refresh it separately, run `bun run env:sync`. Only the public client URL is copied; keep backend environment variables in `packages/backend/.env.local`.

To rebuild the Arbio demo data, run this from the project root after the initial Convex setup:

```bash
bun run seed
```

`bun run seed` synchronizes the current backend code, deletes existing data in all seed-managed tables, and imports fresh demo data. It works on empty, previously seeded, and partially seeded databases. No separate clear step is needed. The terminal shows status messages while running and a summary when finished.

Resets run as background jobs; the CLI polls committed progress so a long reset does not depend on one long-lived HTTP request. Resets are serialized with an expiring database lease. Deletion advances through the tables with a pagination cursor, imports use bounded batches, and failed mutations are retried for transaction conflicts. If the terminal disconnects, the active job continues; a new `bun run seed` waits for it and then rebuilds the demo again. `bun run seed:clear` remains available if you only want to empty the demo tables.

Authentication is not configured yet. The app starts without Clerk keys. When authentication is needed, follow the [Convex + Clerk guide](https://docs.convex.dev/auth/clerk).

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see the web application.
Your app will connect to the Convex cloud backend automatically.

## UI Customization

React web apps in this stack share shadcn/ui primitives through `packages/ui`.

- Change design tokens and global styles in `packages/ui/src/styles/globals.css`
- Update shared primitives in `packages/ui/src/components/*`
- Adjust shadcn aliases or style config in `packages/ui/components.json` and `apps/web/components.json`

### Add more shared components

Run this from the project root to add more primitives to the shared UI package:

```bash
npx shadcn@latest add accordion dialog popover sheet table -c packages/ui
```

Import shared components like this:

```tsx
import { Button } from "@my-better-t-app/ui/components/button";
```

### Add app-specific blocks

If you want to add app-specific blocks instead of shared primitives, run the shadcn CLI from `apps/web`.

## Environment Configuration

Each app owns its environment schema in `.env.schema`. Varlock generates `src/env.ts` during installation; run `bun run env:generate` after changing a schema. Commit schemas, and keep secrets in ignored env files or your deployment platform.

Import the generated `ENV` accessor in application code. Shared database and auth packages receive configuration or initialized clients from the application. See [Varlock's monorepo guide](https://varlock.dev/guides/monorepos/).

Bun's automatic env loading is disabled in `bunfig.toml`; the framework integration or server bootstrap loads Varlock. Node deployments must include Varlock and its dependencies alongside the app schema.

All commands listed below run from the project root. Package-specific commands automatically run in the owning package directory so tools find their configuration and env files. Any additional standalone Node/Bun tools that use Varlock must also run in the owning app directory. `env:generate` only generates TypeScript files; it does not initialize environment values in a subsequent command.

## Connecting real devices

Real sensors are registered on the **Geräte** page (`/devices`) with a name and, optionally, the apartment they are installed in. The apartment can be changed later on the same page. New apartments can be added on the **Apartments** page with "Apartment hinzufügen". An apartment with a device assigned shows that device's live measurements instead of demo data. Each device gets its own URL, `https://<deployment>.convex.site/sensors/<key>`, shown on the page with a copy button. Anyone who knows the URL can send data, so there is no other secret. Deleting the device on the page invalidates the URL.

Send measurements as an HTTP `POST` with a JSON body. The `Content-Type` header is optional:

```bash
curl -X POST https://<deployment>.convex.site/sensors/<key> -d '{"internetOk": true, "temperatureC": 21.4}'
```

- All fields are optional. A `{}` body works as a heartbeat. Additional number, boolean or text fields (e.g. `"rssi": -61`) are stored as-is and shown in the table.
- `measuredAt` (Unix seconds, Unix ms or ISO string) sets the measurement time. Without it, or with an obviously wrong device clock, the receive time is used.
- Buffered readings can be sent as an array `[{…}, {…}]` (max. 500). Readings with the same `measuredAt` are stored only once, so resending after a failed request is safe.
- Response: `200 {"ok": true, "accepted": 1, "duplicates": 0}`, `400` with an error message for invalid JSON or field types, `404` for an unknown URL. A `GET` on the URL shows whether it is valid.

ESP32 (Arduino) example:

```cpp
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

const char* SENSOR_URL = "https://<deployment>.convex.site/sensors/<key>"; // copy from the Geräte page

int sendReading(bool internetOk, float temperatureC) {
  WiFiClientSecure client;
  client.setInsecure(); // skips certificate validation; fine for the prototype
  HTTPClient http;
  http.begin(client, SENSOR_URL);
  String body = String("{\"internetOk\":") + (internetOk ? "true" : "false") + ",\"temperatureC\":" + String(temperatureC, 1) + "}";
  int status = http.POST(body);
  http.end();
  return status; // anything other than 200: keep the reading and retry later
}
```

Registered devices live in the `sensors` and `sensorReadings` tables. Each reading stores the apartment the device was assigned to when it arrived, so moving a device does not rewrite history. Devices reference apartments by their stable `externalId`. `bun run seed` does not touch devices, readings or apartments created in the app, and assignments to imported apartments survive a reset.

## Deployment

Production frontend: [arbio-bhh26.vercel.app](https://arbio-bhh26.vercel.app).

`.github/workflows/ci-cd.yml` runs on every push and pull request:

- **CI** (all branches and PRs): installs dependencies through [Aikido Safe Chain](https://github.com/AikidoSec/safe-chain), then runs typecheck, build and tests.
- **Deploy** (push to `main` only): `convex deploy` builds the web app with the production Convex URL and pushes the Convex functions, then the built `apps/web/dist` is deployed to Vercel production.

Safe Chain blocks known malware and, by default, package versions published less than 48 hours ago. If a fresh dependency gets blocked, wait or pin an older version.

`bunfig.toml` also sets a 48-hour minimum release age when resolving new dependencies. Installs in CI use the committed lockfile. After a successful production deployment, the workflow checks the Convex health query and the frontend's `/` and `/tickets` routes.

One-time setup (repository secrets):

1. **Convex:** in the Convex dashboard, open the project's production deployment → Settings → generate a **Production Deploy Key**, then run `gh secret set CONVEX_DEPLOY_KEY`.
2. **Vercel:** create a token at https://vercel.com/account/tokens scoped to the project's team, then run `gh secret set VERCEL_TOKEN --repo konstibob/arbio-bhh26`. The Vercel project `arbio-bhh26` is configured in the `konstibobs-projects` team. Set repository variables `VERCEL_ORG_ID` to the team's ID and `VERCEL_PROJECT_ID` to the project's ID (both are available in Vercel settings or `.vercel/project.json` after linking locally). The workflow uses these IDs directly: adding `--scope` would require a user lookup that team-scoped tokens cannot perform. Deployment runs through GitHub Actions; no separate Vercel Git build is needed.

The stable production URL is shown in the workflow run summary. Feature branches and pull requests run CI only; they do not update the live app.

## Project Structure

```
./
├── apps/
│   ├── web/         # Frontend application (React + TanStack Router)
├── packages/
│   ├── ui/          # Shared shadcn/ui components and styles
│   ├── backend/     # Convex backend functions and schema
│   │   ├── convex/    # Convex functions and schema
│   │   └── .env.local # Convex environment variables
```

## Available Scripts

Run these commands from the project root; no directory changes are needed. Additional CLI arguments are forwarded, for example `bun run seed --help`.

Use `bun run <script>` for these package scripts. `bunx` runs CLI executables directly and bypasses the package directory forwarding configured here.

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications
- `bun run start`: Start the web development server (alias for the web package's `start`)
- `bun run serve`: Preview the built web application; run `bun run build` first
- `bun run test`: Run backend seed regression tests and the web application's tests
- `bun run dev:web`: Start only the web application
- `bun run dev:server`: Start only the Convex backend development process
- `bun run dev:setup`: Setup and configure your Convex project
- `bun run seed`: Synchronize backend code and rebuild all Arbio demo data, replacing existing seed-managed data
- `bun run seed:clear`: Delete all data in the tables managed by the seed
- `bun run env:generate`: Regenerate the frontend environment types
- `bun run env:sync`: Copy the Convex client URL into the frontend environment
- `bun run check-types`: Check TypeScript types across the frontend, backend, and UI package
