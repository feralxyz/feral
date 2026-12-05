import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { defineConfig } from "vite";
import { handle } from "./api/handler.ts";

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
  };
  return { name: "feral-api", configureServer: mount, configurePreviewServer: mount };
}

export default defineConfig({
  plugins: [feralApi()],
  build: {
    rollupOptions: { input: findPages(root) },
  },
});
