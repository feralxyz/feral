// The parts of a coin page that follow the live market: the quote, the opening line, the key
// figures, the supply and today's point on the price chart. Used by the daily page build and,
// every 30 minutes, by functions/crypto/_middleware.ts with the figures the collector stores in KV.
// No Node or Bun APIs here: this also runs on Cloudflare.

import { cls, coins, dayName, DAY, iso, MINUS, money, pctSpan, price, priceChange, signed, stamp, T, whole } from "./format";

/** One coin's market figures, from CoinGecko /coins/markets. */
export interface LiveCoin {
  id: string;
  sym: string;
  name: string;
  rank: number;
  px: number;
  c24: number; // dollars
  p24: number | null; // percent
  p7: number | null;
  p30: number | null;
  p1y: number | null;
  mc: number;
  fdv: number | null;
  vol: number;
  circ: number;
  total: number | null;
  max: number | null;
  ath: number;
  athD: string;
  atl: number;
  atlD: string;
}

export interface Live {
  t: number; // when fetched, ms
  total: number; // all crypto, dollars
  btcIssued: number; // percent of 21 million
  m: Record<string, LiveCoin>;
}

export function liveCoin(m: {
  id: string; symbol: string; name: string; market_cap_rank: number; current_price: number; price_change_24h: number;
  price_change_percentage_24h: number | null; price_change_percentage_7d_in_currency?: number | null;
  price_change_percentage_30d_in_currency?: number | null; price_change_percentage_1y_in_currency?: number | null;
  market_cap: number; fully_diluted_valuation: number | null; total_volume: number; circulating_supply: number;
  total_supply: number | null; max_supply: number | null; ath: number; ath_date: string; atl: number; atl_date: string;
}): LiveCoin {
  return {
    id: m.id, sym: m.symbol.toUpperCase(), name: m.name, rank: m.market_cap_rank, px: m.current_price, c24: m.price_change_24h ?? 0,
    p24: m.price_change_percentage_24h ?? null, p7: m.price_change_percentage_7d_in_currency ?? null,
    p30: m.price_change_percentage_30d_in_currency ?? null, p1y: m.price_change_percentage_1y_in_currency ?? null,
    mc: m.market_cap, fdv: m.fully_diluted_valuation, vol: m.total_volume, circ: m.circulating_supply,
    total: m.total_supply, max: m.max_supply || null, ath: m.ath, athD: m.ath_date?.slice(0, 10), atl: m.atl, atlD: m.atl_date?.slice(0, 10),
  };
}

const ORD = ["", "", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const share = (c: LiveCoin, l: Live) => ((c.mc / l.total) * 100).toFixed(1);

export function quoteHtml(c: LiveCoin, l: Live) {
  const k = cls(c.p24);
  return `<p class="co-quote"><span class="co-px">${price(c.px)}</span><span class="co-chg"><span class="${k}">${c.c24 < 0 ? MINUS : "+"}${priceChange(c.c24)}</span> (<span class="${k}">${signed(c.p24 ?? 0)}</span>) in 24 hours</span><span class="note__meta">${c.sym}. Number ${c.rank} by market value. ${stamp(l.t)}.</span></p>`;
}

/** rec: the record close and its day; stable: held to a currency or to gold. */
export function ledeHtml(c: LiveCoin, l: Live, rec: { v: number; d: string } | null, stable: boolean) {
  let s = c.rank === 1 ? "The largest coin" : c.rank <= 10 ? `The ${ORD[c.rank]} largest coin` : `The number ${c.rank} coin by market value`;
  s += `, ${share(c, l)}% of all crypto.`;
  if (stable) s += " Held to a currency or to gold, so its price is meant not to move.";
  else if (rec) {
    const below = Math.round((1 - c.px / rec.v) * 100);
    s += ` Its record close was ${price(rec.v)} on ${dayName(rec.d)}, and ${below <= 0 ? "it is near it now" : `it now stands ${below}% below it`}.`;
    if (c.p1y != null) s += ` Over a year it is ${c.p1y < 0 ? "down" : "up"} ${Math.abs(Math.round(c.p1y))}%.`;
  }
  return `<p class="lede">${s}</p>`;
}

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;

export function asideHtml(c: LiveCoin, l: Live) {
  const fdv = c.fdv ?? c.px * (c.max ?? c.total ?? c.circ);
  const items = [
    kpi("Market value", money(c.mc), `${share(c, l)}% of all crypto`),
    kpi("If every coin existed", money(fdv), c.max ? "at the maximum supply" : "no maximum: the coins there are"),
    kpi("Traded in 24 hours", money(c.vol), `${((c.vol / c.mc) * 100).toFixed(1)}% of its value`),
    kpi("In circulation", coins(c.circ), c.max ? `of ${coins(c.max)} at most` : "no maximum set"),
    kpi("Week", pctSpan(c.p7), `Month ${pctSpan(c.p30)}`),
    kpi("Year", pctSpan(c.p1y), `24 hours ${pctSpan(c.p24)}`),
    kpi("Record", price(c.ath), `${dayName(c.athD)}, within a day`),
    kpi("Lowest ever", price(c.atl), dayName(c.atlD)),
  ];
  return `<aside class="report__side dd__side" aria-labelledby="side-title"><h2 class="report__side-title" id="side-title">Key figures</h2><ul class="kpi">${items.join("")}</ul><p class="report__src">CoinGecko, ${stamp(l.t)}.</p></aside>`;
}

/** The Supply section's figure and source line. */
export function supplyHtml(c: LiveCoin, l: Live) {
  const fig = c.max
    ? `<div class="su"><i><b style="width:${((c.circ / c.max) * 100).toFixed(2)}%"></b></i><p>${Math.round((c.circ / c.max) * 100)}% issued: ${whole(c.circ)} of ${whole(c.max)} at most. ${whole(Math.max(0, c.max - c.circ))} are still to come.</p></div>`
    : `<div class="su"><p>${whole(c.circ)} ${c.sym} in circulation, with no maximum set: more can be issued. For comparison, Bitcoin has issued ${l.btcIssued.toFixed(1)}% of its 21 million.</p></div>`;
  return `${fig}<p class="co-src">CoinGecko, ${stamp(l.t)}.</p>`;
}

const DATA = /(<script type="application\/json" id="btc-data">)([\s\S]*?)(<\/script>)/;
export const asJsonScript = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

/** The highest close (today's live price left out) and its day. */
export function recordClose(j: { start: string; p: (number | null)[] }) {
  let best = -1;
  for (let i = 0; i < j.p.length - 1; i++) if (j.p[i] != null && (best < 0 || j.p[i]! > j.p[best]!)) best = i;
  return best < 0 ? null : { v: j.p[best]!, d: iso(T(j.start) + best * DAY) };
}

/**
 * Today's price into the chart data: replaces the last value when it is today's, else carries
 * the last value forward over the missing days (the daily build puts the real closes back).
 */
export function withToday(j: { start: string; p: (number | null)[]; now: [string, number] }, t: number, px: number) {
  const today = iso(t);
  const idx = Math.round((T(today) - T(j.start)) / DAY);
  if (idx < j.p.length - 1) return j; // older than the page's own data
  const last = j.p[j.p.length - 1];
  while (j.p.length < idx) j.p.push(last);
  j.p[idx] = px;
  j.now = [today, px];
  return j;
}

const replaceOnce = (html: string, re: RegExp, to: string) => html.replace(re, () => to);

/** A coin page with the live figures put in. Returns the page unchanged if anything is missing. */
export function applyLive(html: string, slug: string, l: Live, stable: boolean): string {
  const c = l.m[slug];
  const data = html.match(DATA);
  if (!c || !data) return html;
  const j = JSON.parse(data[2]);
  if (j.t && j.t >= l.t) return html; // the page was built after these figures were fetched
  withToday(j, l.t, c.px);
  let out = html.replace(DATA, (_, a, _b, z) => a + asJsonScript(j) + z);
  out = replaceOnce(out, /<p class="co-quote">[\s\S]*?<\/p>/, quoteHtml(c, l));
  out = replaceOnce(out, /<p class="lede">[\s\S]*?<\/p>/, ledeHtml(c, l, recordClose(j), stable));
  out = replaceOnce(out, /<aside class="report__side dd__side"[\s\S]*?<\/aside>/, asideHtml(c, l));
  out = out.replace(/(<section aria-labelledby="cs-h">[\s\S]*?<\/p>)<div class="su">[\s\S]*?<p class="co-src">[^<]*<\/p>/, (_, a) => a + supplyHtml(c, l));
  return out;
}
