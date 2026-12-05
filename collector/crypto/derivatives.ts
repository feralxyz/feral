// crypto/derivatives: Bitcoin options and futures from Deribit's public API (no key), realised
// volatility from Coin Metrics. Formulas matched to the old page:
//   DVOL: each day's close (today's so far); since 4 Mar 2024.
//   Realised: 30 daily log moves to and including the day, x sqrt(365); none for today.
//   Funding: each UTC day's average hourly rate (interest_1h) x 24 x 365, as %; from 1 Jun 2026.
//   Smile: the largest expiry, puts below the price and calls above, strikes 0.5 to 1.8 x the index.

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, money, pctSpan, price, stamp, T, whole } from "./format";
import { coinMetrics } from "./sources";

const API = "https://www.deribit.com/api/v2/public";
const deribit = async <T>(path: string): Promise<T> => (await getJson<{ result: T }>(`${API}${path}`)).result;

const DVOL_START = "2024-03-04";
const FUND_START = "2026-06-01";
const MONTHS: Record<string, number> = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
/** "25DEC26" as a day. */
const expiryDay = (s: string) => {
  const m = s.match(/^(\d{1,2})([A-Z]{3})(\d{2})$/)!;
  return iso(Date.UTC(2000 + Number(m[3]), MONTHS[m[2]], Number(m[1])));
};

interface Book {
  instrument_name: string;
  mark_price: number;
  open_interest: number;
  mark_iv?: number;
}

/** Signed to 2 decimals, classed by its sign: "−0.12%". */
const pct2 = (v: number) => {
  const r = Number(v.toFixed(2));
  return `<span class="${r > 0 ? "up" : r < 0 ? "down" : ""}">${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(2)}%</span>`;
};

async function dvolDaily(today: string) {
  const out = new Map<string, number>();
  // Deribit returns at most ~1,000 points a call: fetch a year at a time.
  for (let a = T(DVOL_START); a <= T(today); a += 365 * DAY) {
    const r = await deribit<{ data: number[][] }>(`/get_volatility_index_data?currency=BTC&start_timestamp=${a}&end_timestamp=${Math.min(a + 365 * DAY, Date.now())}&resolution=1D`);
    for (const row of r.data) out.set(iso(row[0]), row[4]);
  }
  return out;
}

async function fundingDaily(today: string) {
  const by = new Map<string, number[]>();
  // About 30 days of hourly rates per call.
  for (let a = T(FUND_START); a <= T(today); a += 30 * DAY) {
    const r = await deribit<{ timestamp: number; interest_1h: number }[]>(`/get_funding_rate_history?instrument_name=BTC-PERPETUAL&start_timestamp=${a}&end_timestamp=${Math.min(a + 30 * DAY, Date.now())}`);
    for (const x of r) {
      const d = iso(x.timestamp);
      if (!by.has(d)) by.set(d, []);
      by.get(d)!.push(x.interest_1h);
    }
  }
  return by;
}

export async function derivativesParts() {
  const t = Date.now();
  const today = iso(t);
  const st = stamp(t);

  // DVOL and realised volatility, one value a day.
  const dv = await dvolDaily(today);
  const n = Math.round((T(today) - T(DVOL_START)) / DAY) + 1;
  const days = [...Array(n)].map((_, i) => iso(T(DVOL_START) + i * DAY));
  const dvol = days.map((d) => (dv.has(d) ? Math.round(dv.get(d)! * 100) / 100 : null));
  const cm = (await coinMetrics("btc", ["PriceUSD"], iso(T(DVOL_START) - 40 * DAY))).PriceUSD;
  const real = days.map((d) => {
    const xs: number[] = [];
    for (let k = 29; k >= 0; k--) {
      const a = cm.get(iso(T(d) - k * DAY)), b = cm.get(iso(T(d) - (k + 1) * DAY));
      if (a && b) xs.push(Math.log(a / b));
    }
    if (xs.length < 30) return null;
    const m = xs.reduce((s, x) => s + x, 0) / xs.length;
    return Math.round(Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) * Math.sqrt(365) * 1000) / 10;
  });

  // Funding, a yearly rate per day.
  const fb = await fundingDaily(today);
  const fn = Math.round((T(today) - T(FUND_START)) / DAY) + 1;
  const fund = [...Array(fn)].map((_, i) => {
    const xs = fb.get(iso(T(FUND_START) + i * DAY));
    return xs?.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 24 * 365 * 100 * 1000) / 1000 : null;
  });

  // Futures and options now.
  const index = (await deribit<{ index_price: number }>("/get_index_price?index_name=btc_usd")).index_price;
  const futures = await deribit<Book[]>("/get_book_summary_by_currency?currency=BTC&kind=future");
  const options = await deribit<Book[]>("/get_book_summary_by_currency?currency=BTC&kind=option");

  const perp = futures.find((f) => f.instrument_name === "BTC-PERPETUAL")!;
  const dated = futures
    .filter((f) => f.instrument_name !== "BTC-PERPETUAL")
    .map((f) => {
      const day = expiryDay(f.instrument_name.split("-")[1]);
      const inDays = Math.round((T(day) - T(today)) / DAY);
      const over = (f.mark_price / index - 1) * 100;
      return { f, day, inDays, over, yearly: inDays > 7 ? (over * 365) / inDays : null };
    })
    .sort((a, b) => a.day.localeCompare(b.day));
  const curve = dated.filter((x) => x.yearly != null).map((x) => [x.inDays, Math.round(x.yearly! * 100) / 100, x.day]);
  const futRows = [
    `<tr><th scope="row">Perpetual</th><td>${price(perp.mark_price)}</td><td>${pct2((perp.mark_price / index - 1) * 100)}</td><td>see Funding</td><td>${money(perp.open_interest)}</td></tr>`,
    ...dated.map((x) => `<tr><th scope="row">${dayName(x.day)}</th><td>${price(x.f.mark_price)}</td><td>${pct2(x.over)}</td><td>${x.yearly == null ? "n/a" : pctSpan(x.yearly)}</td><td>${money(x.f.open_interest)}</td></tr>`),
  ].join("");
  const futOpen = futures.reduce((s, f) => s + f.open_interest, 0);
  const threeMonth = dated.filter((x) => x.yearly != null).sort((a, b) => Math.abs(a.inDays - 91) - Math.abs(b.inDays - 91))[0];

  // Options by expiry.
  const byExp = new Map<string, { k: number; call: boolean; oi: number; iv?: number }[]>();
  for (const o of options) {
    const [, e, k, cp] = o.instrument_name.split("-");
    const day = expiryDay(e);
    if (!byExp.has(day)) byExp.set(day, []);
    byExp.get(day)!.push({ k: Number(k), call: cp === "C", oi: o.open_interest, iv: o.mark_iv });
  }
  const exps = [...byExp]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([day, os]) => {
      const calls = os.filter((o) => o.call).reduce((s, o) => s + o.oi, 0);
      const puts = os.filter((o) => !o.call).reduce((s, o) => s + o.oi, 0);
      // Max pain: the strike at which holders would be paid least.
      const strikes = [...new Set(os.map((o) => o.k))].sort((a, b) => a - b);
      let pain = strikes[0], least = Infinity;
      for (const s of strikes) {
        const pay = os.reduce((sum, o) => sum + o.oi * Math.max(0, o.call ? s - o.k : o.k - s), 0);
        if (pay < least) (least = pay), (pain = s);
      }
      return { day, os, calls, puts, pain, inDays: Math.round((T(day) - T(today)) / DAY) };
    });
  const expRows = exps
    .map((e) => `<tr><th scope="row">${dayName(e.day)}</th><td>${e.inDays <= 0 ? "today" : e.inDays === 1 ? "1 day" : `${e.inDays} days`}</td><td>${whole(e.calls)}</td><td>${whole(e.puts)}</td><td>${e.calls ? (e.puts / e.calls).toFixed(2) : "n/a"}</td><td>${money((e.calls + e.puts) * index)}</td><td>${price(e.pain)}</td></tr>`)
    .join("");
  const largest = [...exps].sort((a, b) => b.calls + b.puts - (a.calls + a.puts))[0];
  const allCalls = exps.reduce((s, e) => s + e.calls, 0), allPuts = exps.reduce((s, e) => s + e.puts, 0);

  // The smile of the largest expiry.
  const smile = [...new Set(largest.os.map((o) => o.k))]
    .filter((k) => k >= 0.5 * index && k <= 1.8 * index)
    .sort((a, b) => a - b)
    .map((k) => {
      const o = largest.os.find((x) => x.k === k && x.call === k >= index);
      return o?.iv ? [k, Math.round(o.iv * 100) / 100] : null;
    })
    .filter(Boolean) as [number, number][];
  const ivAt = (x: number) => {
    for (let i = 1; i < smile.length; i++)
      if (smile[i][0] >= x) {
        const [k0, v0] = smile[i - 1], [k1, v1] = smile[i];
        return v0 + ((v1 - v0) * (x - k0)) / (k1 - k0);
      }
    return smile.at(-1)?.[1] ?? 0;
  };
  const atm = Math.round(ivAt(index)), lo = Math.round(ivAt(0.8 * index)), hi = Math.round(ivAt(1.2 * index));

  // Figures for the text.
  const nowDvol = dvol.at(-1) ?? dvol.filter((v) => v != null).at(-1)!;
  const past = dvol.slice(0, -1).filter((v) => v != null) as number[];
  const rank = Math.round((past.filter((v) => v < nowDvol).length / past.length) * 100);
  const lastReal = real.filter((v) => v != null).at(-1)!;
  const fundVals = fund.filter((v) => v != null) as number[];
  const longs = fundVals.filter((v) => v > 0).length;
  const last30 = fundVals.slice(-30);
  const avg30 = last30.reduce((s, v) => s + v, 0) / last30.length;
  const lastFund = fundVals.at(-1)!;
  const d1 = (v: number) => v.toFixed(1);

  const data = { start: DVOL_START, d: days.map((_, i) => i), dvol, real: [...real.slice(0, -1), null], fund: { start: FUND_START, d: fund.map((_, i) => i), v: fund }, curve, smile, und: Math.round(index * 100) / 100 };

  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>Deribit</span><span>Updated ${st}</span><span>Refreshed every 30 minutes</span></p>` },
    {
      from: '<canvas class="vr__c" role="img" aria-label="',
      to: '"></canvas>',
      html: `<canvas class="vr__c" role="img" aria-label="DVOL, the yearly swing Bitcoin options price in for the next 30 days, each day since ${dayName(DVOL_START)}, with the swing that actually happened behind it. Today ${d1(nowDvol)}%."></canvas>`,
    },
    {
      from: '<p class="vr__date dvh__fig" aria-hidden="true">',
      to: "</p>",
      html: `<p class="vr__date dvh__fig" aria-hidden="true"><b>${d1(nowDvol)}%</b><span>The market expects Bitcoin to move about ${d1(nowDvol / 19)}% a day over the next month</span></p>`,
    },
    {
      from: '<p class="fr__intro">DVOL is what options price in',
      to: "</p>",
      html: `<p class="fr__intro">DVOL is what options price in for the next 30 days, as a yearly figure: Bitcoin's VIX. Today it stands at ${d1(nowDvol)}%, higher than on ${rank}% of days since ${dayName(DVOL_START)}; over the last 30 days the price actually swung at ${d1(lastReal)}%. Divide a yearly figure by 19 for a day's move.</p>`,
    },
    {
      from: '<p class="lens-read vm-read" data-read="fund" aria-live="polite">',
      to: "</p>",
      html: `<p class="lens-read vm-read" data-read="fund" aria-live="polite">Longs paid on ${longs} of the last ${fundVals.length} days · 30-day average ${pctSpan(avg30)} a year</p>`,
    },
    { from: '<th scope="col">Open</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Open</th></tr></thead><tbody>${futRows}</tbody>` },
    { from: '<p class="fr__src">Deribit, mark prices against its Bitcoin index of ', to: "</p>", html: `<p class="fr__src">Deribit, mark prices against its Bitcoin index of ${price(index)}, ${st}.</p>` },
    {
      from: '<p class="fr__intro">The volatility options price in at each strike',
      to: "</p>",
      html: `<p class="fr__intro">The volatility options price in at each strike, for the largest expiry, ${dayName(largest.day)}. A left side higher than the right means protection against a fall costs more than a bet on a rise.</p>`,
    },
    {
      from: '<div class="vm-plot" data-chart="smile"></div><p class="lens-read vm-read">',
      to: "</p>",
      html: `<div class="vm-plot" data-chart="smile"></div><p class="lens-read vm-read">At the price ${atm}% · 20% below, ${lo}% · 20% above, ${hi}% · ${lo > hi ? "protection against a fall costs more than a bet on a rise" : "a bet on a rise costs more than protection against a fall"}</p>`,
    },
    { from: '<th scope="col">Max pain</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Max pain</th></tr></thead><tbody>${expRows}</tbody>` },
    { from: '<p class="fr__src">Deribit, ', to: ". Deribit holds most", html: `<p class="fr__src">Deribit, ${st}. Deribit holds most` },
    {
      from: '<script type="application/json" id="dv-data">',
      to: "</script>",
      html: `<script type="application/json" id="dv-data">${JSON.stringify(data)}</script>`,
    },
    {
      from: '<ul class="kpi">',
      to: "</aside>",
      html: `<ul class="kpi">${[
        kpi("DVOL", `${d1(nowDvol)}%`, "expected, next 30 days"),
        kpi("Actual", `${d1(lastReal)}%`, "last 30 days"),
        kpi("Funding", pctSpan(lastFund), "a year, latest day"),
        kpi("3-month future", pctSpan(threeMonth?.yearly ?? null), "a year over Bitcoin"),
        kpi("Options open", money((allCalls + allPuts) * index), `${whole(allCalls + allPuts)} bitcoin`),
        kpi("Futures open", money(futOpen), `perpetual ${money(perp.open_interest)}`),
        kpi("Puts per call", (allPuts / allCalls).toFixed(2), "all expiries"),
        kpi("Largest expiry", dayName(largest.day), `max pain ${price(largest.pain)}`),
      ].join("")}</ul><p class="report__src">Deribit, ${st}.</p></aside>`,
    },
  ];
  return { t, parts };
}

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;

export const derivativesPage: PageBuilder = { key: "crypto/derivatives", everyMs: 25 * 60_000, build: derivativesParts };
