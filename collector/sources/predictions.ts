// Prediction markets: the economy question with the most money traded in the last 24 hours.
// Polymarket first (gamma API, no key); Kalshi if Polymarket fails or has nothing open.
// The tile shows the most likely answer and the odds of the top five answers.

import { getJson, round, type Source, type SourceResult } from "../lib";

interface PmMarket {
  groupItemTitle?: string;
  question?: string;
  outcomePrices?: string;
  active?: boolean;
  closed?: boolean;
}
interface PmEvent {
  title: string;
  slug: string;
  volume24hr?: number;
  endDate?: string;
  markets?: PmMarket[];
}

interface KsMarket {
  title?: string;
  yes_sub_title?: string;
  yes_bid_dollars?: string | number;
  last_price_dollars?: string | number;
  volume_24h_fp?: string | number;
  status?: string;
}
interface KsEvent {
  title: string;
  event_ticker: string;
  category?: string;
  markets?: KsMarket[];
}

type Option = { name: string; p: number };

const today = () => new Date().toISOString().slice(0, 10);

function tileFor(question: string, options: Option[], via: string, volume: number): SourceResult {
  const top = options.sort((a, b) => b.p - a.p).slice(0, 5);
  if (!top.length) throw new Error(`${via}: question has no priced answers`);
  return {
    asof: today(),
    tile: {
      value: `${Math.round(top[0].p * 100)}%`,
      caption: top[0].name,
      title: question,
      chart: ["bars", top.map((o) => round(o.p * 100, 1))],
    },
    detail: { via, question, volume24h: Math.round(volume), options: top.map((o) => ({ ...o, p: round(o.p, 4) })) },
  };
}

async function polymarket(): Promise<SourceResult> {
  const events = await getJson<PmEvent[]>(
    "https://gamma-api.polymarket.com/events?tag_slug=economy&active=true&closed=false&order=volume24hr&ascending=false&limit=10",
  );
  for (const ev of events) {
    const options: Option[] = [];
    for (const m of ev.markets ?? []) {
      if (m.closed || m.active === false || !m.outcomePrices) continue;
      const p = Number(JSON.parse(m.outcomePrices)[0]);
      if (Number.isFinite(p)) options.push({ name: m.groupItemTitle || m.question || "Yes", p });
    }
    // A single yes/no market: show Yes and No as the two answers.
    if (options.length === 1) {
      options[0].name = "Yes";
      options.push({ name: "No", p: 1 - options[0].p });
    }
    if (options.length) return tileFor(ev.title, options, "polymarket", ev.volume24hr ?? 0);
  }
  throw new Error("Polymarket: no open economy question");
}

const num = (v: unknown) => Number(v ?? 0) || 0;

async function kalshi(): Promise<SourceResult> {
  let best: { ev: KsEvent; vol: number } | null = null;
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const r = await getJson<{ events: KsEvent[]; cursor?: string }>(
      `https://api.elections.kalshi.com/trade-api/v2/events?status=open&with_nested_markets=true&limit=200${cursor ? `&cursor=${cursor}` : ""}`,
    );
    for (const ev of r.events ?? []) {
      if (!/econom|financ/i.test(ev.category ?? "")) continue;
      const vol = (ev.markets ?? []).reduce((s, m) => s + num(m.volume_24h_fp), 0);
      if (!best || vol > best.vol) best = { ev, vol };
    }
    if (!r.cursor) break;
    cursor = encodeURIComponent(r.cursor);
  }
  if (!best) throw new Error("Kalshi: no open economics question");
  const options = (best.ev.markets ?? [])
    .filter((m) => !m.status || m.status === "active" || m.status === "open")
    .map((m) => ({ name: m.yes_sub_title || m.title || "Yes", p: num(m.last_price_dollars) || num(m.yes_bid_dollars) }))
    .filter((o) => o.p > 0);
  return tileFor(best.ev.title, options, "kalshi", best.vol);
}

export const predictions: Source = {
  name: "predictions",
  async collect() {
    try {
      return await polymarket();
    } catch (err) {
      console.warn(`  predictions: ${(err as Error).message}; trying Kalshi`);
      return await kalshi();
    }
  },
};
