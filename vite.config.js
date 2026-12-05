import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";
import { handle } from "./api/handler.ts";
import { applyLive } from "./collector/crypto/live.ts";
import { PAGE_KEYS } from "./collector/page-keys.ts";
import { applyParts, pageKey } from "./collector/patch.ts";

const root = import.meta.dirname;
const skip = new Set(["node_modules", "dist", "public", "src", "scripts", "api", "collector", "functions", ".same", ".claude"]);

// Every folder with an index.html becomes its own page in the build.
function findPages(dir, pages = {}) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name) || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) findPages(full, pages);
    else if (name === "index.html") {
      const key = relative(root, dir).replaceAll("\\", "/") || "main";
      pages[key] = full;
    }
  }
  return pages;
}

// Feral's data API (api/handler.ts) served at /api by the dev and preview servers.
function feralApi() {
  // Block body on purpose: a function returned from configureServer would be run by Vite later.
  const mount = (server) => {
    server.middlewares.use("/api", async (req, res) => {
      try {
        const r = await handle(new Request(`http://localhost${req.url}`, { method: req.method }));
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(Buffer.from(await r.arrayBuffer()));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: { code: "upstream", message: String(err) } }));
      }
    });
    // Detail pages' data as the collector last built it (collector/data/details), like online.
    server.middlewares.use((req, res, next) => {
      const m = req.url?.match(/^\/hedge-fund-data\/([a-z]+)\/data\.js(\?|$)/);
      const file = m && join(root, "collector", "data", "details", `${m[1]}.json`);
      if (!file || !existsSync(file)) return next();
      res.setHeader("Content-Type", "text/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache");
      res.end(`window.HFDATA=${readFileSync(file, "utf8")};\n`);
    });
  };
  // Coin pages with the collector's last live figures (collector/data/crypto-live.json), as
  // functions/crypto/_middleware.ts does online. Dev server only: the build keeps the pages as they are.
  const coinsFile = join(root, "collector", "crypto", "coins.json");
  const liveFile = join(root, "collector", "data", "crypto-live.json");
  const transformIndexHtml = {
    order: "pre",
    handler(html, ctx) {
      if (!ctx.server) return html;
      // Pages with fresh parts from the collector (collector/data/pages), like functions/_middleware.ts.
      const key = pageKey(ctx.path);
      if (PAGE_KEYS.includes(key)) {
        const f = join(root, "collector", "data", "pages", `${key.replace(/\//g, "__")}.json`);
        return existsSync(f) ? applyParts(html, JSON.parse(readFileSync(f, "utf8"))) : html;
      }
      const m = ctx.path.match(/^\/crypto\/([a-z0-9-]+)\/(index\.html)?$/);
      if (!m || !existsSync(liveFile)) return html;
      const coin = JSON.parse(readFileSync(coinsFile, "utf8"))[m[1]];
      return coin ? applyLive(html, m[1], JSON.parse(readFileSync(liveFile, "utf8")), !!coin.stable) : html;
    },
  };
  return { name: "feral-api", configureServer: mount, configurePreviewServer: mount, transformIndexHtml };
}

export default defineConfig({
  plugins: [feralApi()],
  build: {
    rollupOptions: { input: findPages(root) },
  },
});
