// Cloudflare Pages Function: Feral's company-data API at /api/* on the online site.
// Same code as the local dev server uses (api/handler.ts, mounted by vite.config.js).
// Yahoo refuses its quoteSummary endpoint to Cloudflare's servers, so fundamentals, analysts and peers
// are answered from the daily copies in /api-cache/<TICKER>.json (collector/companies/profiles.ts,
// run at deploy); quotes, news and search still go to Yahoo live.

import { handle, type Saved } from "../../api/handler";

interface Env { ASSETS: { fetch(req: Request | string): Promise<Response> } }

export const onRequest = (ctx: { request: Request; env: Env }) =>
  handle(ctx.request, "/api", async (t) => {
    const r = await ctx.env.ASSETS.fetch(new URL(`/api-cache/${encodeURIComponent(t)}.json`, ctx.request.url).toString());
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    return (await r.json()) as Saved;
  });