// Cloudflare Pages Function: serves the Hedge Fund Data landing page with the latest tiles.
// The collector runs on GitHub every 30 minutes and stores its tiles in the TILES KV store
// (key "tiles", see .github/workflows/collect.yml); this puts them into the page as it is served,
// so fresh figures never need a new upload of the site. Other files under /hedge-fund-data/ pass
// straight through. If the store is empty or unreachable, the page is served as built.

import { applyTiles, type TileSet } from "../../collector/tiles";

interface Env {
  TILES?: { get(key: string, type: "json"): Promise<unknown> };
}

export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) => {
  const res = await ctx.next();
  const path = new URL(ctx.request.url).pathname;
  const isLanding = path === "/hedge-fund-data" || path === "/hedge-fund-data/" || path === "/hedge-fund-data/index.html";
  if (!isLanding || ctx.request.method !== "GET" || !res.ok || !ctx.env.TILES) return res;
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;

  try {
    const tiles = (await ctx.env.TILES.get("tiles", "json")) as TileSet | null;
    if (!tiles) return res;
    const { html } = applyTiles(await res.text(), tiles);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.delete("etag");
    headers.set("cache-control", "public, max-age=60");
    return new Response(html, { status: res.status, headers });
  } catch {
    return res;
  }
};
