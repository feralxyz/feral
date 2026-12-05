// crypto/bitcoin: the Bitcoin page.
//   btc-data: Coin Metrics daily closes since 18 Jul 2010 (five figures) to yesterday, plus today's
//   CoinGecko price; the halvings.
//   vm-data: from 17 Sep 2014 (when Yahoo's Bitcoin history would start), every day the S&P 500
//   traded: Bitcoin (Coin Metrics), the S&P 500, the Nasdaq Composite, gold futures, the dollar index
//   and TLT with its income (Yahoo Finance, free chart API), five figures, the last value carried
//   over a market's holiday. d is days from the start.
//   Tables: periods in trading days (21, 252, 756, 1260, 2520); volatility from daily moves × √252.

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, money, monthName, pctSpan, price, signed, stamp, T, whole } from "./format";
import { fallsRows } from "./history";
import { asJsonScript } from "./live";
import { coinMetrics, markets } from "./sources";

const BTC_START = "2010-07-18";
const VM_START = "2014-09-17";
const HALVINGS = ["2012-11-28", "2016-07-09", "2020-05-11", "2024-04-20"];
const NEXT_HALVING_BLOCK = 1_050_000;
const YAHOO: [string, string, boolean][] = [
  ["SPX", "^GSPC", false],
  ["NDX", "^IXIC", false],
  ["GOLD", "GC=F", false],
  ["DXY", "DX-Y.NYB", false],
  ["BOND", "TLT", true], // with its income: the adjusted close
];
const NAMES: Record<string, string> = { BTC: "Bitcoin", SPX: "S&amp;P 500", NDX: "Nasdaq", GOLD: "Gold", DXY: "Dollar index", BOND: "Long Treasuries" };
const KEYS = ["BTC", "SPX", "NDX", "GOLD", "DXY", "BOND"];

export interface Vm {
  start: string;
  d: number[];
  s: Record<string, number[]>;
}
export interface Btc {
  start: string;
  p: number[];
}
export interface Now {
  t: number;
  price: number;
  chg24: number;
  chg7: number | null;
  chg1y: number | null;
  cap: number;
  total: number;
  ath: number;
  athDate: string;
  height: number | null;
}

const five = (v: number) => Number(v.toPrecision(5));

async function yahoo(sym: string, adj: boolean, from: number): Promise<Map<string, number>> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${from}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit`;
  const r = await getJson<{ chart: { result: { timestamp: number[]; indicators: { quote: { close: (number | null)[] }[]; adjclose?: { adjclose: (number | null)[] }[] } }[] } }>(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  const res = r.chart.result[0];
  const v = adj ? res.indicators.adjclose![0].adjclose : res.indicators.quote[0].close;
  const out = new Map<string, number>();
  res.timestamp.forEach((ts, i) => {
    if (v[i] != null) out.set(iso(ts * 1000), v[i]!);
  });
  return out;
}

/** Daily moves (simple) of a series. */
const moves = (p: number[]) => p.slice(1).map((v, i) => v / p[i] - 1);
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const sd = (x: number[]) => {
  const m = mean(x);
  return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1));
};
const corr = (a: number[], b: number[]) => {
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => ((ab += (x - ma) * (b[i] - mb)), (aa += (x - ma) ** 2), (bb += (b[i] - mb) ** 2)));
  return ab / Math.sqrt(aa * bb);
};
const maxFall = (p: number[]) => {
  let peak = p[0], worst = 0;
  for (const v of p) (peak = Math.max(peak, v)), (worst = Math.min(worst, v / peak - 1));
  return worst;
};
const dayOf = (vm: Vm, i: number) => iso(T(vm.start) + vm.d[i] * DAY);
const yearly = (p: number[]) => ((p.at(-1)! / p[0]) ** (252 / (p.length - 1)) - 1) * 100;
const vol = (p: number[]) => sd(moves(p)) * Math.sqrt(252) * 100;

/** A 60/40 portfolio of the S&P 500 and TLT with share w in Bitcoin, put back to its weights each month. */
function portfolio(vm: Vm, w: number) {
  const W: Record<string, number> = { BTC: w, SPX: 0.6 * (1 - w), BOND: 0.4 * (1 - w) };
  const v: number[] = [1];
  let hold: Record<string, number> = {};
  const set = (i: number, total: number) => (hold = Object.fromEntries(Object.entries(W).map(([k, x]) => [k, (total * x) / vm.s[k][i]])));
  set(0, 1);
  for (let i = 1; i < vm.d.length; i++) {
    const total = Object.entries(hold).reduce((s, [k, u]) => s + u * vm.s[k][i], 0);
    v.push(total);
    if (dayOf(vm, i).slice(0, 7) !== dayOf(vm, i - 1).slice(0, 7)) set(i, total); // at the close of a month's first day, as the page's slider does
  }
  // Worst calendar year (the first and the current are part years and left in).
  const years = new Map<string, [number, number]>();
  let prev = v[0];
  vm.d.forEach((_, i) => {
    const y = dayOf(vm, i).slice(0, 4);
    if (!years.has(y)) years.set(y, [prev, v[i]]);
    years.get(y)![1] = v[i];
    prev = v[i];
  });
  const worstYear = Math.min(...[...years.values()].map(([a, b]) => b / a - 1));
  return { v, end: v.at(-1)!, yearly: yearly(v), vol: vol(v), fall: maxFall(v), worstYear };
}

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;
const pctPlain = (v: number) => `${Math.round(v)}%`;

export function bitcoinParts(btc: Btc, vm: Vm, now: Now) {
  const st = stamp(now.t);
  const n = vm.d.length, L = n - 1;
  const lastVm = dayOf(vm, L);
  const lastBtc = iso(T(btc.start) + (btc.p.length - 1) * DAY);

  // Returns.
  const PER = [21, 252, 756, 1260, 2520];
  const retRows = KEYS.map((k) => {
    const p = vm.s[k];
    const cells = [...PER.map((b) => (L - b >= 0 ? pctSpan((p[L] / p[L - b] - 1) * 100) : pctSpan(null))), pctSpan((p[L] / p[0] - 1) * 100)];
    return `<tr${k === "BTC" ? " class=me" : ""}><th scope="row">${NAMES[k]}</th>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
  }).join("");

  // Risk.
  const riskRows = KEYS.map((k) => {
    const p = vm.s[k], m = moves(p);
    return `<tr${k === "BTC" ? " class=me" : ""}><th scope="row">${NAMES[k]}</th><td>${pctSpan(yearly(p))}</td><td>${pctPlain(vol(p))}</td><td>${pctSpan(maxFall(p) * 100)}</td><td>${pctSpan(Math.min(...m) * 100)}</td><td>${pctSpan(Math.max(...m) * 100)}</td></tr>`;
  }).join("");

  // The S&P 500's ten worst days.
  const r = (k: string, i: number) => (vm.s[k][i] / vm.s[k][i - 1] - 1) * 100;
  const worst = vm.d.map((_, i) => i).slice(1).sort((a, b) => r("SPX", a) - r("SPX", b)).slice(0, 10);
  const wdRows = worst.map((i) => `<tr><th scope="row">${dayName(dayOf(vm, i))}</th>${["SPX", "BTC", "GOLD", "BOND"].map((k) => `<td>${pctSpan(r(k, i))}</td>`).join("")}</tr>`).join("");
  const fell = (k: string) => worst.filter((i) => Math.round(r(k, i) * 10) < 0).length;

  // Portfolios.
  const pf = [0, 0.01, 0.05, 0.1].map((w) => [w, portfolio(vm, w)] as const);
  const pfRows = pf
    .map(([w, x]) => `<tr><th scope="row">${w ? `${w * 100}% Bitcoin` : "None: 60/40"}</th><td>$${whole(x.end * 10000)}</td><td>${pctSpan(x.yearly)}</td><td>${signed(x.vol).replace("+", "")}</td><td>${pctSpan(x.fall * 100)}</td><td>${pctSpan(x.worstYear * 100)}</td></tr>`)
    .join("");

  // The aside.
  let rec = 0, recI = 0;
  btc.p.forEach((v, i) => v > rec && ((rec = v), (recI = i)));
  const recDay = iso(T(btc.start) + recI * DAY);
  const today = iso(now.t);
  const lastHalving = HALVINGS.at(-1)!;
  const left = now.height != null ? NEXT_HALVING_BLOCK - now.height : null;
  const tail = (k: string, b: number) => moves(vm.s[k].slice(-b - 1));
  const c90 = (k: string) => corr(tail("BTC", 90), tail(k, 90)).toFixed(2);
  const y1 = (k: string) => pctPlain(sd(tail(k, 252)) * Math.sqrt(252) * 100);
  const chgSpan = (v: number | null) => pctSpan(v);

  const aside = [
    kpi("Price", price(now.price), `${chgSpan(now.chg24)} in 24 hours`),
    kpi("Week", chgSpan(now.chg7), `Year ${chgSpan(now.chg1y)}`),
    kpi("Record close", price(rec), dayName(recDay)),
    kpi("From the record", chgSpan((now.price / rec - 1) * 100), "today"),
    kpi("Market value", money(now.cap), `${((now.cap / now.total) * 100).toFixed(1)}% of all crypto`),
    kpi("Last halving", dayName(lastHalving), `${whole((T(today) - T(lastHalving)) / DAY)} days ago`),
    ...(left != null
      ? [
          kpi("Next halving", monthName(iso(now.t + left * 600_000)), `in about ${whole(left)} blocks, at ten minutes a block`),
          kpi("Block height", whole(now.height!), "mempool.space"),
        ]
      : []),
    kpi("With the S&amp;P 500", c90("SPX"), "90-day correlation"),
    kpi("With gold", c90("GOLD"), "90-day correlation"),
    kpi("Bitcoin's volatility", y1("BTC"), "last year"),
    kpi("The S&amp;P 500's", y1("SPX"), "last year"),
  ].join("");

  const btcJson = { start: btc.start, p: btc.p, now: [today, five(now.price)], halvings: HALVINGS };
  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>Coin Metrics, CoinGecko, mempool.space, Yahoo Finance</span><span>Updated ${st}</span><span>Refreshed every 30 minutes</span></p>` },
    { from: '<button type="button" class="chip" data-back="2520"', to: "</div>", html: `<button type="button" class="chip" data-back="2520" aria-pressed="false">10Y</button><button type="button" class="chip" data-back="${L}" aria-pressed="false">2014</button></div>` },
    { from: "(PriceUSD, CC BY-NC 4.0), daily closes to ", to: ";", html: `(PriceUSD, CC BY-NC 4.0), daily closes to ${dayName(lastBtc)};` },
    { from: '<table class="cs-tab btc-falls">', to: "</tbody>", html: `<table class="cs-tab btc-falls"><thead><tr><th scope="col">Record</th><th scope="col">Its close</th><th scope="col">Low</th><th scope="col">Its close</th><th scope="col">Fall</th><th scope="col">Days to the low</th><th scope="col">Days back to the record</th></tr></thead>${fallsRows(btc, 0.7)}` },
    { from: "CoinGecko's record, ", to: ", is the highest", html: `CoinGecko's record, ${price(now.ath)} on ${dayName(now.athDate.slice(0, 10))}, is the highest` },
    { from: "What each gained or lost over each period, to ", to: ".</p>", html: `What each gained or lost over each period, to ${dayName(lastVm)}.</p>` },
    { from: '<th scope="col">Since Sep 2014</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Since Sep 2014</th></tr></thead><tbody>${retRows}</tbody>` },
    { from: '<th scope="col">Best day</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Best day</th></tr></thead><tbody>${riskRows}</tbody>` },
    { from: '<th scope="col">Long Treasuries</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Long Treasuries</th></tr></thead><tbody>${wdRows}</tbody>` },
    { from: '<p class="lens-read vm-read">Bitcoin fell on ', to: "</p>", html: `<p class="lens-read vm-read">Bitcoin fell on ${fell("BTC")} of the ten, gold on ${fell("GOLD")}, long Treasuries on ${fell("BOND")}</p>` },
    { from: '<th scope="col">Worst year</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Worst year</th></tr></thead><tbody>${pfRows}</tbody>` },
    { from: '<script type="application/json" id="vm-data">', to: "</script>", html: `<script type="application/json" id="vm-data">${asJsonScript(vm)}</script>` },
    { from: '<script type="application/json" id="btc-data">', to: "</script>", html: `<script type="application/json" id="btc-data">${asJsonScript(btcJson)}</script>` },
    { from: '<ul class="kpi">', to: "</aside>", html: `<ul class="kpi">${aside}</ul><p class="report__src">CoinGecko, ${st}${now.height != null ? "; mempool.space for the block height" : ""}.</p></aside>` },
  ];
  return parts;
}

/** Fetches everything and builds the parts. */
export async function bitcoinBuild() {
  const t = Date.now();
  const today = iso(t);
  const { byId, total } = await markets([]);
  const m = byId.get("bitcoin")!;
  const cm = (await coinMetrics("btc", ["PriceUSD"], BTC_START)).PriceUSD;
  // Daily closes to yesterday, a missing day carrying the last close.
  const p: number[] = [];
  let last = 0;
  for (let d = T(BTC_START); d < T(today); d += DAY) {
    const v = cm.get(iso(d));
    if (v != null) last = five(v);
    p.push(last);
  }
  const from = T(VM_START) / 1000;
  const mk: Record<string, Map<string, number>> = {};
  for (const [k, sym, adj] of YAHOO) mk[k] = await yahoo(sym, adj, from);
  // Days the S&P 500 closed, before today.
  const days = [...mk.SPX.keys()].filter((d) => d >= VM_START && d < today).sort();
  const vm: Vm = { start: VM_START, d: days.map((d) => Math.round((T(d) - T(VM_START)) / DAY)), s: Object.fromEntries(KEYS.map((k) => [k, [] as number[]])) };
  const carry: Record<string, number> = {};
  for (const d of days) {
    for (const k of KEYS) {
      const v = k === "BTC" ? cm.get(d) : mk[k].get(d);
      if (v != null) carry[k] = five(v);
      vm.s[k].push(carry[k] ?? NaN);
    }
  }
  if (KEYS.some((k) => vm.s[k].some((v) => !Number.isFinite(v)))) throw new Error("a market has no value on the first day");
  const height = await getJson<number>("https://mempool.space/api/blocks/tip/height").catch(() => null);
  const now: Now = {
    t,
    price: m.current_price,
    chg24: m.price_change_percentage_24h,
    chg7: m.price_change_percentage_7d_in_currency ?? null,
    chg1y: m.price_change_percentage_1y_in_currency ?? null,
    cap: m.market_cap,
    total,
    ath: m.ath,
    athDate: m.ath_date,
    height,
  };
  return { t, parts: bitcoinParts({ start: BTC_START, p }, vm, now) };
}

export const bitcoinPage: PageBuilder = { key: "crypto/bitcoin", everyMs: 25 * 60_000, build: bitcoinBuild };
void MINUS;
