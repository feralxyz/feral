// Cloudflare Pages Function: puts the latest market figures into the coin pages as they are served.
// The collector (.github/workflows/collect.yml) stores them every 30 minutes in the TILES KV store
// under "crypto:live"; the rest of each page is rebuilt once a day (collector/crypto/build.ts).
// Anything missing or unreachable leaves the page as built.

import { applyLive, type Live } from "../../collector/crypto/live";
import COINS from "../../collector/crypto/coins.json";

interface Env {
  TILES?: { get(key: string, type: "json"): Promise<unknown> };
}

const COIN_PAGE = /^\/crypto\/([a-z0-9-]+)\/(index\.html)?$/;

export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) => {
  const m = new URL(ctx.request.url).pathname.match(COIN_PAGE);
  const coin = m ? (COINS as Record<string, { stable?: boolean }>)[m[1]] : undefined;
  if (ctx.request.method !== "GET" || !coin || !ctx.env.TILES) return ctx.next();

  const res = await ctx.next();
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  try {
    const live = (await ctx.env.TILES.get("crypto:live", "json")) as Live | null;
    if (!live) return res;
    const html = applyLive(await res.text(), m![1], live, !!coin.stable);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.delete("etag");
    headers.set("cache-control", "public, max-age=60");
    return new Response(html, { status: res.status, headers });
  } catch {
    return res;
  }
};
