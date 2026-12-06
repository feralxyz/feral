// Feral's own data API (Finnhub + FMP).
// Same answers, same shapes, so profile.js and connections.js work unchanged:
//   GET /quote?t=DUK          {price, change, changePct, time}
//   GET /news?t=DUK           {items:[{title, url, source, time}]}
//   GET /analysts?t=DUK       {months:[{period, strongBuy, buy, hold, sell, strongSell}]}
//   GET /fundamentals?t=DUK   {profile, metrics, years}
//   GET /peers?t=DUK          {peers:[{t, name, marketCap, revenueGrowth, operatingMargin, pe, evEbitda}]}
//   GET /search?q=duke        {results:[{t, name, exchange}]}
// Errors: {error:{code, message, retryAfter?}} with code not_found | busy | upstream.
// Every answer is kept in memory for a while; if Yahoo fails, the last good copy is sent with
// stale:true and asOf, which the pages show as "Saved copy from ...".
//
// handle() takes a standard Request, so the same code runs in the Vite dev server (vite.config.js)
// and, later, as a Cloudflare Worker or other serverless function.

import { annual, chart, quoteSummary, search, similar, UpstreamError } from "./yahoo";

const TTL: Record<string, number> = {
  quote: 60_000,
  news: 15 * 60_000,
  analysts: 12 * 3600_000,
  fundamentals: 24 * 3600_000,
  peers: 24 * 3600_000,
  search: 3600_000,
};
const MAX_ENTRIES = 5000;

type Entry = { at: number; data: any };
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<any>>();

async function cached(kind: string, key: string, load: () => Promise<any>) {
  const k = `${kind}:${key}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL[kind]) return hit.data;
  if (inflight.has(k)) return inflight.get(k);
  const p = (async () => {
    try {
      const data = { ...(await load()), asOf: new Date().toISOString() };
      cache.set(k, { at: Date.now(), data });
      if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
      return data;
    } catch (err) {
      if (hit && !(err instanceof UpstreamError && err.code === "not_found")) return { ...hit.data, stale: true };
      throw err;
    } finally {
      inflight.delete(k);
    }
  })();
  inflight.set(k, p);
  return p;
}

const num = (v: any): number | null => {
  const x = typeof v === "object" && v !== null ? v.raw : v;
  return typeof x === "number" && Number.isFinite(x) ? x : null;
};
const pct = (v: any) => {
  const x = num(v);
  return x == null ? null : x * 100;
};
const positive = (x: number | null) => (x != null && x > 0 ? x : null);
const symbolOk =(t: string) => /^\^?[A-Z0-9][A-Z0-9.\-=]{0,19}$/.test(t);

// ---- quote ----
async function quote(t: string) {
  const r = await chart(t);
  const m = r?.meta;
  if (!m || num(m.regularMarketPrice) == null) throw new UpstreamError("not_found", `No price for ${t}`);
  const price = m.regularMarketPrice;
  // previous session's close: the second-to-last daily close, else Yahoo's previousClose
  const closes: number[] = (r.indicators?.quote?.[0]?.close ?? []).filter((x: any) => typeof x === "number");
  const prev = num(m.previousClose) ?? (closes.length >= 2 ? closes[closes.length - 2] : num(m.chartPreviousClose));
  const change = prev != null ? price - prev : null;
  // a week: the close before the 5-session chart window starts
  const wk = num(m.chartPreviousClose);
  return {
    price,
    change,
    changePct: prev ? (change! / prev) * 100 : null,
    week: wk != null ? price - wk : null,
    weekPct: wk ? ((price - wk) / wk) * 100 : null,
    time: m.regularMarketTime,
    currency: m.currency,
    exchange: m.fullExchangeName,
  };
}

// ---- news (past week) ----
async function news(t: string) {
  const j = await search(t, 0, 12);
  const weekAgo = Date.now() / 1000 - 7 * 86400;
  const items = (j.news ?? [])
    .filter((n: any) => n.title && n.link && n.providerPublishTime >= weekAgo)
    .map((n: any) => ({ title: n.title, url: n.link, source: n.publisher || "Yahoo Finance", time: n.providerPublishTime }))
    .sort((a: any, b: any) => b.time - a.time)
    .slice(0, 8);
  return { items };
}

// ---- analysts ----
async function analysts(t: string) {
  const r = await quoteSummary(t, ["recommendationTrend"]);
  if (!r) throw new UpstreamError("not_found", `No company ${t}`);
  return analystsFrom(r);
}
export function analystsFrom(r: Record<string, any>) {
  const now = new Date();
  const months = (r.recommendationTrend?.trend ?? []).map((m: any) => {
    const back = Number(String(m.period).replace(/[^0-9]/g, "")) || 0; // "0m", "-1m", ...
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return {
      period: d.toISOString().slice(0, 10),
      strongBuy: m.strongBuy ?? 0,
      buy: m.buy ?? 0,
      hold: m.hold ?? 0,
      sell: m.sell ?? 0,
      strongSell: m.strongSell ?? 0,
    };
  });
  return { months };
}

// ---- fundamentals ----
const SERIES: [string, string][] = [
  ["revenue", "annualTotalRevenue"],
  ["grossProfit", "annualGrossProfit"],
  ["operatingIncome", "annualOperatingIncome"],
  ["ebitda", "annualEBITDA"],
  ["netIncome", "annualNetIncome"],
  ["eps", "annualDilutedEPS"],
  ["cash", "annualCashCashEquivalentsAndShortTermInvestments"],
  ["debt", "annualTotalDebt"],
  ["netDebt", "annualNetDebt"],
  ["equity", "annualStockholdersEquity"],
  ["assets", "annualTotalAssets"],
  ["operatingCashFlow", "annualOperatingCashFlow"],
  ["capex", "annualCapitalExpenditure"],
  ["freeCashFlow", "annualFreeCashFlow"],
  ["dividends", "annualCashDividendsPaid"],
  ["buybacks", "annualRepurchaseOfCapitalStock"],
];

export const SUMMARY_MODULES = ["price", "assetProfile", "summaryDetail", "defaultKeyStatistics", "financialData"];
export const SERIES_TYPES = SERIES.map(([, y]) => y);

async function fundamentals(t: string) {
  const [r, series] = await Promise.all([
    quoteSummary(t, SUMMARY_MODULES),
    annual(t, SERIES_TYPES).catch(() => ({}) as Record<string, { date: string; value: number }[]>),
  ]);
  if (!r) throw new UpstreamError("not_found", `No company ${t}`);
  return fundamentalsFrom(t, r, series);
}
export function fundamentalsFrom(t: string, r: Record<string, any>, series: Record<string, { date: string; value: number }[]>) {
  const p = r.price ?? {};
  const a = r.assetProfile ?? {};
  const sd = r.summaryDetail ?? {};
  const ks = r.defaultKeyStatistics ?? {};
  const fd = r.financialData ?? {};

  // one row per fiscal year end
  const byEnd = new Map<string, any>();
  for (const [field, type] of SERIES) {
    for (const { date, value } of series[type] ?? []) {
      const row = byEnd.get(date) ?? { end: date, fy: Number(date.slice(0, 4)) };
      row[field] = value;
      byEnd.set(date, row);
    }
  }
  const years = [...byEnd.values()]
    .filter((y) => y.revenue != null || y.netIncome != null)
    .sort((x, y) => x.end.localeCompare(y.end))
    .map((y) => {
      // Yahoo reports spending as negative cash flows; the page expects amounts paid as positives
      for (const k of ["capex", "dividends", "buybacks"]) if (y[k] != null) y[k] = Math.abs(y[k]);
      if (y.netDebt == null && y.debt != null && y.cash != null) y.netDebt = y.debt - y.cash;
      return y;
    });

  const marketCap = num(sd.marketCap) ?? num(p.marketCap);
  const officer = (a.companyOfficers ?? []).find((o: any) => /chief executive|ceo/i.test(o.title ?? "")) ?? a.companyOfficers?.[0];
  const missing = years.length ? [] : ["income"];
  return {
    profile: {
      name: p.longName || p.shortName || t,
      currency: p.currency || sd.currency || "USD",
      exchange: p.exchangeName || null,
      sector: a.sector || null,
      industry: a.industry || null,
      description: a.longBusinessSummary || null,
      ceo: officer?.name || null,
      employees: num(a.fullTimeEmployees),
      city: [a.city, a.country].filter(Boolean).join(", ") || null,
      website: a.website || null,
      ipoDate: null,
      marketCap,
      beta: num(sd.beta),
    },
    metrics: {
      marketCap,
      // multiples of a loss or negative EBITDA mean nothing: leave them out ("n/a" on the page)
      pe: positive(num(sd.trailingPE)),
      eps: num(ks.trailingEps),
      evEbitda: positive(num(ks.enterpriseToEbitda)),
      ps: num(sd.priceToSalesTrailing12Months),
      dividendYield: pct(sd.dividendYield),
      dividendPerShare: num(sd.dividendRate),
      low52: num(sd.fiftyTwoWeekLow),
      high52: num(sd.fiftyTwoWeekHigh),
      beta: num(sd.beta),
      revenueGrowth: pct(fd.revenueGrowth),
      operatingMargin: pct(fd.operatingMargins),
    },
    years,
    missing,
  };
}

// ---- peers ----
export const peerRow = (s: string, r: Record<string, any>) => ({
  t: s,
  name: r.price?.longName || r.price?.shortName || s,
  marketCap: num(r.summaryDetail?.marketCap) ?? num(r.price?.marketCap),
  revenueGrowth: pct(r.financialData?.revenueGrowth),
  operatingMargin: pct(r.financialData?.operatingMargins),
  pe: num(r.summaryDetail?.trailingPE),
  evEbitda: num(r.defaultKeyStatistics?.enterpriseToEbitda),
});
async function peers(t: string) {
  const others = (await similar(t)).filter((s) => s !== t).slice(0, 5);
  const rows = await Promise.all(
    [t, ...others].map(async (s) => {
      try {
        const r = await quoteSummary(s, ["price", "summaryDetail", "defaultKeyStatistics", "financialData"]);
        return r ? peerRow(s, r) : null;
      } catch {
        return null;
      }
    }),
  );
  return { peers: rows.filter(Boolean) };
}

// ---- search ----
async function find(q: string) {
  const j = await search(q, 10, 0);
  const results = (j.quotes ?? [])
    .filter((x: any) => x.quoteType === "EQUITY" && x.symbol)
    .map((x: any) => ({ t: x.symbol, name: x.longname || x.shortname || x.symbol, exchange: x.exchDisp || x.exchange }));
  return { results };
}

// ---- HTTP ----
const json = (body: unknown, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": maxAge ? `public, max-age=${maxAge}` : "no-store",
    },
  });

const ROUTES: Record<string, (arg: string) => Promise<any>> = { quote, news, analysts, fundamentals, peers };

/** A day's saved answers for one company: what the collector (collector/companies/profiles.ts) wrote. */
export interface Saved { asOf: string; fundamentals?: any; analysts?: any; peers?: any }
const SAVED_ROUTES = new Set(["fundamentals", "analysts", "peers"]);

/** Handles a request whose path is relative to the API root, e.g. /quote?t=DUK.
 *  `saved` (online only) gives the collector's daily copy for a ticker: Yahoo refuses quoteSummary to
 *  Cloudflare's servers, so fundamentals, analysts and peers come from that copy when there is one. */
export async function handle(req: Request, base = "", saved?: (t: string) => Promise<Saved | null>): Promise<Response> {
  const url = new URL(req.url);
  const route = url.pathname.slice(base.length).replace(/^\/+|\/+$/g, "");
  if (req.method === "OPTIONS") return json({}, 204);
  if (req.method !== "GET") return json({ error: { code: "bad_request", message: "GET only" } }, 405);
  try {
    if (route === "search") {
      const q = (url.searchParams.get("q") ?? "").trim().slice(0, 60);
      if (!q) return json({ results: [] });
      return json(await cached("search", q.toLowerCase(), () => find(q)), 200, 300);
    }
    const fn = ROUTES[route];
    if (!fn) return json({ error: { code: "not_found", message: `No route /${route}` } }, 404);
    const t = (url.searchParams.get("t") ?? "").trim().toUpperCase();
    if (!symbolOk(t)) return json({ error: { code: "bad_request", message: "Give a ticker as ?t=" } }, 400);
    if (saved && SAVED_ROUTES.has(route)) {
      const s = await saved(t).catch(() => null);
      const body = s?.[route as keyof Saved];
      if (body) return json({ ...body, asOf: s!.asOf }, 200, 3600);
    }
    return json(await cached(route, t, () => fn(t)), 200, Math.min(TTL[route] / 1000, 300));
  } catch (err) {
    if (err instanceof UpstreamError) {
      const status = err.code === "not_found" ? 404 : err.code === "busy" ? 429 : 502;
      return json({ error: { code: err.code, message: err.message, retryAfter: err.retryAfter } }, status);
    }
    return json({ error: { code: "upstream", message: (err as Error).message } }, 500);
  }
}
