// Cloudflare Pages Function: puts fresh parts into the pages listed in collector/page-keys.ts as
// they are served. The collector (.github/workflows/collect.yml) stores them in the TILES KV store
// as "page:<key>"; see collector/patch.ts. Other paths pass straight through, without a KV read.
// Anything missing or unreachable leaves the page as built.

import { PAGE_KEYS } from "../collector/page-keys";
import { applyParts, pageKey, type PageParts } from "../collector/patch";

interface Env {
  TILES?: { get(key: string, type: "json"): Promise<unknown> };
}

const KEYS = new Set(PAGE_KEYS);

export const onRequest = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) => {
  const url = new URL(ctx.request.url);
  const key = pageKey(url.pathname);
  if (ctx.request.method !== "GET" || !KEYS.has(key) || !ctx.env.TILES) return ctx.next();

  const res = await ctx.next();
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  try {
    const p = (await ctx.env.TILES.get(`page:${key}`, "json")) as PageParts | null;
    if (!p) return res;
    const html = applyParts(await res.text(), p);
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    headers.delete("etag");
    headers.set("cache-control", "public, max-age=60");
    return new Response(html, { status: res.status, headers });
  } catch {
    return res;
  }
};
