// Cloudflare Pages Function: Feral's company-data API at /api/* on the online site.
// Same code as the local dev server uses (api/handler.ts, mounted by vite.config.js).

import { handle } from "../../api/handler";

export const onRequest = (ctx: { request: Request }) => handle(ctx.request, "/api");
