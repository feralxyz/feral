// Prediction markets page: the 80 busiest open questions (money traded in the last 24 hours)
// on Polymarket and on Kalshi, about rates, the economy, markets, tech, crypto, geopolitics
// and elections (sports and entertainment left out). Each answer: [label, price now,
// price a day ago, 24h volume, total volume]; prices are the market's odds, 0..1.

import type { Detail } from "../detail";
import { getJson, round } from "../lib";

const PER_VENUE = 80;
type Opt = [string, number, number | null, number, number];
interface Ev {
  v: "Polymarket" | "Kalshi";
  id: string;
  t: string;
  u: string;
  g: string[];
  end: string | null;
  v24: number;
  vol: number;
  o: Opt[];
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const byPrice = (a: Opt, b: Opt) => b[1] - a[1];

// ---- Polymarket (gamma API) ----
const PM_TAGS = ["economy", "finance", "fed-rates", "business", "crypto", "ai", "tech", "geopolitics", "politics", "elections", "world"];
const PM_SKIP = /sports|soccer|football|basketball|nba|nfl|mlb|nhl|tennis|golf|esports|culture|movies|music|celebrit|awards|games/i;

interface PmMarket {
  groupItemTitle?: string;
  question?: string;
  outcomePrices?: string;
  oneDayPriceChange?: number;
  volume24hr?: number;
  volumeNum?: number;
  volume?: string;
  closed?: boolean;
  active?: boolean;
}
interface PmEvent {
  id: string;
  title: string;
  slug: string;
  endDate?: string;
  volume24hr?: number;
  volume?: number;
  tags?: { label: string }[];
  markets?: PmMarket[];
}

async function polymarket(): Promise<Ev[]> {
  const seen = new Map<string, PmEvent>();
  for (const tag of PM_TAGS) {
    const evs = await getJson<PmEvent[]>(
      `https://gamma-api.polymarket.com/events?tag_slug=${tag}&active=true&closed=false&order=volume24hr&ascending=false&limit=100`,
    ).catch(() => [] as PmEvent[]);
    for (const e of evs) seen.set(e.id, e);
  }
  const out: Ev[] = [];
  for (const e of seen.values()) {
    const g = (e.tags ?? []).map((t) => t.label).sort();
    if (g.some((t) => PM_SKIP.test(t))) continue;
    const o: Opt[] = [];
    for (const m of e.markets ?? []) {
      if (m.closed || m.active === false || !m.outcomePrices) continue;
      const p = Number(JSON.parse(m.outcomePrices)[0]);
      if (!Number.isFinite(p)) continue;
      const prev = m.oneDayPriceChange == null ? null : round(p - m.oneDayPriceChange, 4);
      o.push([m.groupItemTitle || (e.markets!.length === 1 ? "Yes" : m.question || "Yes"), round(p, 4), prev, Math.round(num(m.volume24hr)), Math.round(num(m.volumeNum ?? m.volume))]);
    }
    if (!o.length) continue;
    out.push({ v: "Polymarket", id: `poly:${e.id}`, t: e.title, u: `https://polymarket.com/event/${e.slug}`, g, end: e.endDate ?? null, v24: Math.round(num(e.volume24hr)), vol: Math.round(num(e.volume)), o: o.sort(byPrice) });
  }
  if (out.length < 20) throw new Error(`Polymarket: only ${out.length} questions`);
  return out.sort((a, b) => b.v24 - a.v24).slice(0, PER_VENUE);
}

// ---- Kalshi (trade API) ----
const KS_SKIP = /sports|entertainment|social|weather|climate|mentions|culture/i;

interface KsMarket {
  yes_sub_title?: string;
  title?: string;
  status?: string;
  last_price_dollars?: string | number;
  previous_price_dollars?: string | number;
  yes_bid_dollars?: string | number;
  volume_24h_fp?: string | number;
  volume_fp?: string | number;
  close_time?: string;
}
interface KsEvent {
  event_ticker: string;
  series_ticker?: string;
  title: string;
  category?: string;
  markets?: KsMarket[];
}

const KS_API = "https://api.elections.kalshi.com/trade-api/v2/events?status=open&with_nested_markets=true";

/**
 * Kalshi has far too many open questions to scan them all, so: every open question in the
 * series the page already follows (Fed decision, CPI, ...: next month's appear by themselves),
 * plus the first pages of the general list to find new ones.
 */
async function kalshi(followed: string[]): Promise<Ev[]> {
  const events = new Map<string, KsEvent>();
  for (const series of followed) {
    const r = await getJson<{ events: KsEvent[] }>(`${KS_API}&series_ticker=${encodeURIComponent(series)}&limit=50`).catch(() => ({ events: [] }));
    for (const e of r.events ?? []) events.set(e.event_ticker, { series_ticker: series, ...e });
  }
  let cursor = "";
  for (let page = 0; page < 15; page++) {
    const r = await getJson<{ events: KsEvent[]; cursor?: string }>(`${KS_API}&limit=200${cursor ? `&cursor=${cursor}` : ""}`);
    for (const e of r.events ?? []) if (!events.has(e.event_ticker)) events.set(e.event_ticker, e);
    if (!r.cursor) break;
    cursor = encodeURIComponent(r.cursor);
  }

  const out: Ev[] = [];
  {
    for (const e of events.values()) {
      if (KS_SKIP.test(e.category ?? "")) continue;
      const live = (e.markets ?? []).filter((m) => !m.status || m.status === "active" || m.status === "open");
      const o: Opt[] = live
        .map((m): Opt => {
          const p = num(m.last_price_dollars) || num(m.yes_bid_dollars);
          const prev = m.previous_price_dollars == null ? null : num(m.previous_price_dollars);
          // Kalshi counts contracts; in dollars that's about contracts x price.
          return [m.yes_sub_title || m.title || "Yes", round(p, 4), prev, Math.round(num(m.volume_24h_fp) * p), Math.round(num(m.volume_fp) * p)];
        })
        .filter((x) => x[1] > 0);
      if (!o.length) continue;
      const v24 = o.reduce((s, x) => s + x[3], 0);
      if (!v24) continue;
      const ends = live.map((m) => m.close_time).filter(Boolean).sort() as string[];
      out.push({
        v: "Kalshi",
        id: `kalshi:${e.event_ticker}`,
        t: e.title,
        u: `https://kalshi.com/markets/${(e.series_ticker ?? e.event_ticker.split("-")[0]).toLowerCase()}`,
        g: [e.category ?? "Other"],
        end: ends[ends.length - 1] ?? null,
        v24,
        vol: o.reduce((s, x) => s + x[4], 0),
        o: o.sort(byPrice),
      });
    }
  }
  if (out.length < 20) throw new Error(`Kalshi: only ${out.length} questions`);
  return out.sort((a, b) => b.v24 - a.v24).slice(0, PER_VENUE);
}

export const predictionsDetail: Detail = {
  name: "predictions",
  everyMs: 25 * 60_000,
  async build(prev) {
    const fetched = { ...(prev?.fetched ?? {}) } as Record<string, string>;
    const old: Ev[] = prev?.ev ?? [];
    const venue = async (name: "Polymarket" | "Kalshi", fn: () => Promise<Ev[]>) => {
      try {
        const evs = await fn();
        fetched[name] = stamp();
        return evs;
      } catch (err) {
        console.warn(`  predictions: ${(err as Error).message}, keeping its last questions`);
        return old.filter((e) => e.v === name);
      }
    };
    const pm = await venue("Polymarket", polymarket);
    // Series followed: those of the questions shown last time (from their kalshi.com links).
    const followed = [...new Set(old.filter((e) => e.v === "Kalshi").map((e) => e.u.split("/").pop()!.toUpperCase()))];
    const ks = await venue("Kalshi", () => kalshi(followed));
    if (!pm.length && !ks.length) throw new Error("no venue could be read");
    return { fetched, ev: [...pm, ...ks] };
  },
};
