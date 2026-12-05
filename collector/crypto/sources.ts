// Crypto data sources, both free without a key:
//   CoinGecko: live prices, market values, supply, records, exchanges (public API, ~30 calls a minute)
//   Coin Metrics Community: daily closes (PriceUSD) and network data, for coins it covers

import { getJson } from "../lib";

const CG = "https://api.coingecko.com/api/v3";
const CM = "https://community-api.coinmetrics.io/v4";

// The keyless public API allows only a few calls a minute. A free CoinGecko "Demo" key
// (COINGECKO_API_KEY, optional) allows 30 a minute.
let CG_KEY = process.env.COINGECKO_API_KEY?.trim() || "";
let CG_GAP = CG_KEY ? 2500 : 6500;

let nextCg = 0;
/** CoinGecko call, spaced out; when told to slow down, waits as long as it says and retries. */
export async function coingecko<T>(path: string): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = Math.max(0, nextCg - Date.now());
    nextCg = Math.max(nextCg, Date.now()) + CG_GAP;
    if (wait) await Bun.sleep(wait);
    const headers: Record<string, string> = { accept: "application/json" };
    if (CG_KEY) headers["x-cg-demo-api-key"] = CG_KEY;
    const res = await fetch(`${CG}${path}`, { headers, signal: AbortSignal.timeout(60_000) });
    if (CG_KEY && (res.status === 400 || res.status === 401 || res.status === 403)) {
      console.log("  CoinGecko refused the API key; carrying on without it");
      CG_KEY = "";
      CG_GAP = 6500;
      continue;
    }
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after")) || 30;
      console.log(`  CoinGecko asks to wait ${after} s`);
      nextCg = Date.now() + Math.min(after, 120) * 1000;
      continue;
    }
    if (!res.ok) throw new Error(`CoinGecko ${res.status} for ${path}`);
    return (await res.json()) as T;
  }
  throw new Error(`CoinGecko: still limited after retries (${path})`);
}

export interface Market {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  market_cap: number;
  market_cap_rank: number;
  fully_diluted_valuation: number | null;
  total_volume: number;
  price_change_24h: number;
  price_change_percentage_24h: number;
  circulating_supply: number;
  total_supply: number | null;
  max_supply: number | null;
  ath: number;
  ath_change_percentage: number;
  ath_date: string;
  atl: number;
  atl_date: string;
  last_updated: string;
  price_change_percentage_7d_in_currency?: number;
  price_change_percentage_30d_in_currency?: number;
  price_change_percentage_1y_in_currency?: number;
  sparkline_in_7d?: { price: number[] };
}

const MARKET_Q = "vs_currency=usd&price_change_percentage=24h,7d,30d,1y";

/** The 100 largest coins, plus any of `ids` outside them; with `sparkline`, the 250 largest and their last 7 days. */
export async function markets(ids: string[], sparkline = false): Promise<{ top: Market[]; byId: Map<string, Market>; total: number }> {
  // One fetch serves every user in the same run (the live figures and the Prices page).
  const memoKey = `${sparkline}|${ids.join(",")}`;
  const hit = memo.get(memoKey);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.r;
  const r = await fetchMarkets(ids, sparkline);
  memo.set(memoKey, { at: Date.now(), r });
  return r;
}
type MarketsResult = { top: Market[]; byId: Map<string, Market>; total: number };
const memo = new Map<string, { at: number; r: MarketsResult }>();

async function fetchMarkets(ids: string[], sparkline: boolean): Promise<MarketsResult> {
  const all = await coingecko<Market[]>(`/coins/markets?${MARKET_Q}&order=market_cap_desc&per_page=${sparkline ? 250 : 100}&page=1&sparkline=${sparkline}`);
  const top = all.slice(0, 100);
  const byId = new Map(all.map((m) => [m.id, m]));
  const rest = ids.filter((id) => !byId.has(id));
  for (let i = 0; i < rest.length; i += 100) {
    const more = await coingecko<Market[]>(`/coins/markets?${MARKET_Q}&ids=${rest.slice(i, i + 100).join(",")}&per_page=100&sparkline=${sparkline}`);
    for (const m of more) byId.set(m.id, m);
  }
  const g = await coingecko<{ data: { total_market_cap: { usd: number } } }>("/global");
  return { top, byId, total: g.data.total_market_cap.usd };
}

/** A year of daily prices, as { start, p } (the last value is the latest price). */
export async function cgYear(id: string): Promise<{ start: string; p: number[]; byDay: Map<string, number> }> {
  const r = await coingecko<{ prices: [number, number][] }>(`/coins/${id}/market_chart?vs_currency=usd&days=365&interval=daily`);
  const byDay = new Map<string, number>();
  for (const [t, v] of r.prices) byDay.set(new Date(t).toISOString().slice(0, 10), v);
  const days = [...byDay.keys()].sort();
  return { start: days[0], p: days.map((d) => byDay.get(d)!), byDay };
}

/** The exchanges where a coin traded most in 24 hours: [exchange, main pair, dollars]. */
export async function cgExchanges(id: string): Promise<{ rows: [string, string, number][]; total: number }> {
  const r = await coingecko<{ tickers: { market: { name: string }; base: string; target: string; converted_volume: { usd: number } }[] }>(
    `/coins/${id}/tickers?order=volume_desc&depth=false`,
  );
  const by = new Map<string, { v: number; pair: string; best: number }>();
  let total = 0;
  for (const t of r.tickers ?? []) {
    const v = t.converted_volume?.usd ?? 0;
    total += v;
    const e = by.get(t.market.name) ?? { v: 0, pair: "", best: -1 };
    e.v += v;
    if (v > e.best) (e.best = v), (e.pair = `${t.base}/${t.target}`);
    by.set(t.market.name, e);
  }
  const rows = [...by].sort((a, b) => b[1].v - a[1].v).slice(0, 10).map(([n, e]) => [n, e.pair, e.v] as [string, string, number]);
  return { rows, total };
}

let nextCm = 0;
/** Coin Metrics daily metrics for one asset from a date: { metric: { day: value } }. */
export async function coinMetrics(asset: string, metrics: string[], since: string) {
  const out: Record<string, Map<string, number>> = Object.fromEntries(metrics.map((m) => [m, new Map()]));
  let url: string | undefined =
    `${CM}/timeseries/asset-metrics?assets=${asset}&metrics=${metrics.join(",")}&frequency=1d&start_time=${since}&page_size=10000`;
  while (url) {
    const wait = Math.max(0, nextCm - Date.now());
    nextCm = Math.max(nextCm, Date.now()) + 700; // community limit: 10 calls in 6 seconds
    if (wait) await Bun.sleep(wait);
    const r: { data?: Record<string, string>[]; next_page_url?: string; error?: { message: string } } = await getJson(url);
    if (r.error) throw new Error(`Coin Metrics ${asset}: ${r.error.message}`);
    for (const row of r.data ?? []) {
      const day = row.time.slice(0, 10);
      for (const m of metrics) if (row[m] != null) out[m].set(day, Number(row[m]));
    }
    url = r.next_page_url;
  }
  return out;
}

/** Coin Metrics assets with daily closes (PriceUSD). */
export async function cmPricedAssets(): Promise<Set<string>> {
  const r = await getJson<{ data: { asset: string; metrics: { metric: string }[] }[] }>(`${CM}/catalog-v2/asset-metrics?metrics=PriceUSD&page_size=10000`)
    .catch(() => getJson<{ data: { asset: string }[] }>(`${CM}/catalog/assets?metrics=PriceUSD`));
  return new Set((r.data ?? []).map((a) => a.asset));
}

/** Market value of all stablecoins (CoinGecko's stablecoin category). */
export async function stablecoinCap(): Promise<number> {
  const cats = await coingecko<{ id: string; market_cap: number }[]>("/coins/categories");
  const c = cats.find((x) => x.id === "stablecoins");
  if (!c) throw new Error("no stablecoin category");
  return c.market_cap;
}