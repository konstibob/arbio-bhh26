import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { varlockVitePlugin } from "@varlock/vite-integration";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { discoverNearby } from "../../scripts/lan-discovery";
import { readWorktreePorts } from "../../scripts/sync-env.mjs";

const worktreePorts = readWorktreePorts();

export default defineConfig({
  server: {
    // Matches ports.web in scripts/sync-env.mjs, so parallel worktrees don't collide.
    port: worktreePorts.web,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [
    varlockVitePlugin({ ssrInjectMode: "auto-load" }),
    tailwindcss(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    {
      name: "local-arbio-discovery",
      configureServer(server) {
        server.middlewares.use("/__arbio/discover", async (req, res) => {
          const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "");
          const host = req.headers.host ?? "";
          const localHost = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
          const sameOrigin = req.headers.origin === `http://${host}` || req.headers.origin === `https://${host}`;
          if (!local || !localHost || !sameOrigin || req.method !== "POST" || req.headers["x-arbio-search"] !== "1") {
            res.writeHead(403).end();
            return;
          }
          try {
            const target = new URL(req.url ?? "/", "http://localhost").searchParams.get("hardwareId");
            if (target !== null && !/^[0-9a-f]{12}$/.test(target)) { res.writeHead(400).end(); return; }
            const devices = await discoverNearby(target ?? undefined);
            res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(devices));
          } catch { res.writeHead(503).end(); }
        });
      },
    },
  ],
});
