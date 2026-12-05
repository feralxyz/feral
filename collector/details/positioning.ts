// Positioning page.
//   cot:  27 futures markets, speculators (non-commercial traders) from the CFTC Commitments of
//         Traders legacy report, futures only: 156 weekly rows [date, long, short, net, net % of
//         open interest, open interest]; p = the latest net % between its 3-year low and high
//   sh:   600 most traded US stocks and ETFs: share of each day's volume sold short, last 30
//         trading days, from FINRA's daily short-sale volume files (off-exchange trading)
//   mkt:  the same share across every symbol, per day

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Detail } from "../detail";
import { DATA_DIR, getJson, round } from "../lib";

const COT_API = "https://publicreporting.cftc.gov/resource/6dca-aqww.json";
const MARKETS: [code: string, name: string, group: string][] = [
  ["13874A", "E-mini S&P 500", "Equities"],
  ["209742", "E-mini Nasdaq-100", "Equities"],
  ["239742", "E-mini Russell 2000", "Equities"],
  ["1170E1", "VIX", "Equities"],
  ["042601", "2-year Treasury note", "Rates"],
  ["044601", "5-year Treasury note", "Rates"],
  ["043602", "10-year Treasury note", "Rates"],
  ["020601", "Treasury bond", "Rates"],
  ["045601", "Fed funds", "Rates"],
  ["098662", "US dollar index", "Currencies"],
  ["099741", "Euro", "Currencies"],
  ["097741", "Japanese yen", "Currencies"],
  ["096742", "British pound", "Currencies"],
  ["092741", "Swiss franc", "Currencies"],
  ["090741", "Canadian dollar", "Currencies"],
  ["232741", "Australian dollar", "Currencies"],
  ["095741", "Mexican peso", "Currencies"],
  ["067651", "WTI crude oil", "Commodities"],
  ["023651", "Natural gas", "Commodities"],
  ["088691", "Gold", "Commodities"],
  ["084691", "Silver", "Commodities"],
  ["085692", "Copper", "Commodities"],
  ["002602", "Corn", "Commodities"],
  ["005602", "Soybeans", "Commodities"],
  ["001602", "Wheat", "Commodities"],
  ["133741", "Bitcoin", "Crypto"],
  ["146021", "Ether", "Crypto"],
];
const WEEKS = 156;

const FINRA = "https://cdn.finra.org/equity/regsho/daily/CNMSshvol";
const FINRA_DIR = join(DATA_DIR, "finra");
const DAYS = 30;
const STOCKS = 600;
const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

type Week = [string, number, number, number, number, number];

async function cot() {
  const since = iso(Date.now() - (WEEKS + 2) * 7 * DAY);
  const out: { n: string; g: string; p: number; w: Week[] }[] = [];
  for (const [code, n, g] of MARKETS) {
    const q = new URLSearchParams({
      cftc_contract_market_code: code,
      $where: `report_date_as_yyyy_mm_dd >= '${since}'`,
      $order: "report_date_as_yyyy_mm_dd ASC",
      $limit: "400",
      $select: "report_date_as_yyyy_mm_dd,open_interest_all,noncomm_positions_long_all,noncomm_positions_short_all",
    });
    const rows = await getJson<Record<string, string>[]>(`${COT_API}?${q}`);
    const w: Week[] = rows
      .map((r) => {
        const L = Number(r.noncomm_positions_long_all), S = Number(r.noncomm_positions_short_all), oi = Number(r.open_interest_all);
        return [r.report_date_as_yyyy_mm_dd.slice(0, 10), L, S, L - S, oi ? round(((L - S) / oi) * 100) : 0, oi] as Week;
      })
      .filter((x) => x[5] > 0)
      .slice(-WEEKS);
    if (w.length < 52) throw new Error(`CFTC: only ${w.length} weeks for ${n}`);
    // p: where the latest net % sits between its 3-year low (0) and high (100)
    const xs = w.map((x) => x[4]), lo = Math.min(...xs), hi = Math.max(...xs);
    out.push({ n, g, p: hi > lo ? Math.round(((xs[xs.length - 1] - lo) / (hi - lo)) * 100) : 50, w });
  }
  return out;
}

/** One day's FINRA file, kept as { symbol: [short, total] } plus the all-symbol share; null if none. */
async function finraDay(day: string): Promise<{ mkt: number; s: Record<string, [number, number]> } | null> {
  const file = join(FINRA_DIR, `${day}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const res = await fetch(`${FINRA}${day.replaceAll("-", "")}.txt`, { signal: AbortSignal.timeout(60_000) });
  if (res.status === 403 || res.status === 404) return null; // holiday, or not published yet
  if (!res.ok) throw new Error(`FINRA ${res.status} for ${day}`);
  const lines = (await res.text()).trim().split("\n").slice(1);
  let S = 0, T = 0;
  const s: Record<string, [number, number]> = {};
  for (const line of lines) {
    const c = line.split("|");
    if (c.length < 5) continue;
    const sh = Number(c[2]), tot = Number(c[4]);
    if (!Number.isFinite(sh) || !Number.isFinite(tot) || tot <= 0) continue;
    S += sh;
    T += tot;
    if (tot >= 200_000) s[c[1]] = [Math.round(sh), Math.round(tot)];
  }
  if (!T) return null;
  const data = { mkt: round((S / T) * 100), s };
  mkdirSync(FINRA_DIR, { recursive: true });
  writeFileSync(file, JSON.stringify(data));
  return data;
}

async function shorts() {
  // Weekdays from 45 days ago to today; the files that exist are the trading days.
  const days: string[] = [];
  for (let t = Date.now() - 45 * DAY; t <= Date.now(); t += DAY) {
    const d = new Date(t);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(iso(t));
  }
  const got: { day: string; mkt: number; s: Record<string, [number, number]> }[] = [];
  for (const day of days.reverse()) {
    if (got.length >= DAYS) break;
    const f = await finraDay(day);
    if (f) got.push({ day, ...f });
  }
  got.reverse();
  if (got.length < 20) throw new Error(`FINRA: only ${got.length} days read`);
  // Drop cached days that fell out of the window.
  const keep = new Set(got.map((g) => `${g.day}.json`));
  for (const f of readdirSync(FINRA_DIR)) if (!keep.has(f)) rmSync(join(FINRA_DIR, f));

  const latest = got[got.length - 1].s;
  const top = Object.entries(latest).sort((a, b) => b[1][1] - a[1][1]).slice(0, STOCKS);
  const sh: Record<string, { r: (number | null)[]; v: number; a: number }> = {};
  for (const [sym, [, total]] of top) {
    let S = 0, T = 0;
    const r = got.map((g) => {
      const x = g.s[sym];
      if (!x) return null;
      S += x[0];
      T += x[1];
      return round((x[0] / x[1]) * 100, 1);
    });
    sh[sym] = { r, v: total, a: round((S / T) * 100, 1) };
  }
  return { dates: got.map((g) => g.day), mkt: got.map((g) => g.mkt), sh };
}

export const positioningDetail: Detail = {
  name: "positioning",
  everyMs: 3 * 3600_000,
  async build(prev) {
    const s = await shorts();
    let c = prev?.cot;
    try {
      c = await cot();
    } catch (err) {
      if (!c) throw err;
      console.warn(`  positioning: ${(err as Error).message}, keeping futures`);
    }
    const asof = c.reduce((m: string, x: { w: Week[] }) => (x.w[x.w.length - 1][0] > m ? x.w[x.w.length - 1][0] : m), "");
    // The CFTC publishes Tuesday's positions on the Friday after; the next report is 10 days on.
    const next = iso(Date.parse(`${asof}T00:00:00Z`) + 10 * DAY);
    return { asof, next, ...s, cot: c };
  },
};
