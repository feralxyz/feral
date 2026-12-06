// Cloudflare Pages Function: serves Hedge Fund Data with the latest collected figures.
// The collector runs on GitHub every 30 minutes and stores its results in the TILES KV store
// (see .github/workflows/collect.yml):
//   "tiles"          the landing page's tiles, put into its HTML as it is served
//   "detail:<name>"  a detail page's whole data.js (window.HFDATA=...)
// Fresh figures never need a new upload of the site. Anything missing or unreachable in the
// store falls back to the files as built.

import { applyTiles, type TileSet } from "../../collector/tiles";

interface Env {
  TILES?: { get(key: string, type: "json" | "text"): Promise<unknown> };
}

const DETAIL = /^\/hedge-fund-data\/([a-z]+)\/data\.js$/;

export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) => {
  const path = new URL(ctx.request.url).pathname;
  const kv = ctx.env.TILES;
  if (ctx.request.method !== "GET" || !kv) return ctx.next();

  if (path === "/hedge-fund-data/cx.js") {
    try {
      const js = (await kv.get("cx", "text")) as string | null;
      if (js) return new Response(js, { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=600" } });
    } catch {
      // fall through to the built file
    }
    return ctx.next();
  }

  const detail = path.match(DETAIL);
  if (detail) {
    try {
      const js = (await kv.get(`detail:${detail[1]}`, "text")) as string | null;
      if (js) {
        return new Response(js, {
          headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "public, max-age=300" },
        });
      }
    } catch {
      // fall through to the built file
    }
    return ctx.next();
  }

  const res = await ctx.next();
  const isLanding = path === "/hedge-fund-data" || path === "/hedge-fund-data/" || path === "/hedge-fund-data/index.html";
  if (!isLanding || !res.ok) return res;
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;

  try {
    const tiles = (await kv.get("tiles", "json")) as TileSet | null;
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
