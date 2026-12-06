// The fact pack for one US session's close note: every figure the note quotes, from Yahoo Finance
// (closes) and FRED (the Treasury curve, breakevens, real yields). Nothing in the note is not in here.

import { yahooChart } from "../yahoo";
import { fredMap } from "../fred";

export interface Inst { sym: string; n: string; g: string; dp?: number; short?: string }

// The groups follow the note's sections.
export const INSTRUMENTS: Inst[] = [
  // the US indices
  { sym: "^GSPC", n: "S&P 500", g: "us" }, { sym: "^NDX", n: "Nasdaq 100", g: "us" }, { sym: "^DJI", n: "Dow", g: "us" },
  { sym: "^RUT", n: "Russell 2000", g: "us" }, { sym: "RSP", n: "Equal-weight S&P 500", g: "style" }, { sym: "IWD", n: "Russell 1000 Value", g: "style" },
  { sym: "IWF", n: "Russell 1000 Growth", g: "style" }, { sym: "MTUM", n: "momentum (MTUM)", g: "style" }, { sym: "USMV", n: "minimum volatility (USMV)", g: "style" },
  { sym: "QUAL", n: "quality (QUAL)", g: "style" },
  // sectors
  { sym: "XLK", n: "Technology", g: "sector" }, { sym: "XLV", n: "Health care", g: "sector" }, { sym: "XLF", n: "Financials", g: "sector" },
  { sym: "XLY", n: "Cons. discretionary", g: "sector" }, { sym: "XLP", n: "Cons. staples", g: "sector" }, { sym: "XLE", n: "Energy", g: "sector" },
  { sym: "XLI", n: "Industrials", g: "sector" }, { sym: "XLB", n: "Materials", g: "sector" }, { sym: "XLU", n: "Utilities", g: "sector" },
  { sym: "XLRE", n: "Real estate", g: "sector" }, { sym: "XLC", n: "Communications", g: "sector" },
  // credit
  { sym: "TLT", n: "Long UST (TLT)", g: "credit" }, { sym: "IEF", n: "7-10Y UST (IEF)", g: "credit" }, { sym: "LQD", n: "US IG (LQD)", g: "credit" },
  { sym: "HYG", n: "US HY (HYG)", g: "credit" }, { sym: "EMB", n: "EM USD (EMB)", g: "credit" }, { sym: "BKLN", n: "Loans (BKLN)", g: "credit" },
  // FX (a rise in USD/xxx is a stronger dollar)
  { sym: "DX-Y.NYB", n: "Dollar index", g: "fx" }, { sym: "EURUSD=X", n: "EUR/USD", g: "fx", dp: 4 }, { sym: "GBPUSD=X", n: "GBP/USD", g: "fx", dp: 4 },
  { sym: "USDJPY=X", n: "USD/JPY", g: "fx" }, { sym: "USDCHF=X", n: "USD/CHF", g: "fx", dp: 4 }, { sym: "AUDUSD=X", n: "AUD/USD", g: "fx", dp: 4 },
  { sym: "USDCNY=X", n: "USD/CNY", g: "fx", dp: 4 }, { sym: "USDMXN=X", n: "USD/MXN", g: "fx", dp: 4 }, { sym: "USDBRL=X", n: "USD/BRL", g: "fx", dp: 4 },
  // commodities, front-month futures
  { sym: "CL=F", n: "WTI crude", g: "cmd" }, { sym: "BZ=F", n: "Brent", g: "cmd" }, { sym: "NG=F", n: "Natural gas", g: "cmd", dp: 3 },
  { sym: "GC=F", n: "Gold", g: "cmd" }, { sym: "SI=F", n: "Silver", g: "cmd" }, { sym: "HG=F", n: "Copper", g: "cmd", dp: 3 },
  { sym: "ZW=F", n: "Wheat", g: "agri" }, { sym: "ZC=F", n: "Corn", g: "agri" }, { sym: "ZS=F", n: "Soybeans", g: "agri" },
  // volatility
  { sym: "^VIX", n: "VIX", g: "vol" }, { sym: "^VIX9D", n: "VIX 9-day", g: "vol" }, { sym: "^VIX3M", n: "VIX 3-month", g: "vol" },
  { sym: "^VVIX", n: "VVIX", g: "vol" }, { sym: "^MOVE", n: "MOVE", g: "vol" },
  // digital assets (New York close)
  { sym: "BTC-USD", n: "Bitcoin", g: "crypto" }, { sym: "ETH-USD", n: "Ether", g: "crypto" }, { sym: "SOL-USD", n: "Solana", g: "crypto" },
  { sym: "XRP-USD", n: "XRP", g: "crypto", dp: 4 },
  // international, each at its own close
  { sym: "^N225", n: "Nikkei 225", g: "asia" }, { sym: "^HSI", n: "Hang Seng", g: "asia" }, { sym: "000001.SS", n: "Shanghai", g: "asia" },
  { sym: "^KS11", n: "KOSPI", g: "asia" }, { sym: "^TWII", n: "Taiex", g: "asia" }, { sym: "^AXJO", n: "ASX 200", g: "asia" },
  { sym: "^BSESN", n: "Sensex", g: "asia" }, { sym: "^NSEI", n: "Nifty 50", g: "asia" }, { sym: "^STI", n: "Straits Times", g: "asia" },
  { sym: "^FTSE", n: "FTSE 100", g: "europe" }, { sym: "^GDAXI", n: "DAX 40", g: "europe" }, { sym: "^FCHI", n: "CAC 40", g: "europe" },
  { sym: "^STOXX50E", n: "Euro Stoxx 50", g: "europe" }, { sym: "^IBEX", n: "IBEX 35", g: "europe" }, { sym: "FTSEMIB.MI", n: "FTSE MIB", g: "europe" },
  { sym: "^AEX", n: "AEX", g: "europe" }, { sym: "^SSMI", n: "SMI", g: "europe" },
  { sym: "^GSPTSE", n: "S&P/TSX", g: "americas" }, { sym: "^BVSP", n: "Bovespa", g: "americas" }, { sym: "^MXX", n: "IPC Mexico", g: "americas" },
];

/** The Feral watchlist of US large caps (as on the copied notes and the watchlist breadth dashboard). */
export const WATCHLIST = ["AAPL", "AMD", "AMZN", "AVGO", "BAC", "BRK-B", "COST", "CRM", "CVX", "GOOGL", "GS", "JPM", "KO", "LLY", "META", "MS", "MSFT", "NFLX", "NVDA", "ORCL", "PFE", "TSLA", "UNH", "V", "WMT", "XOM"];
export const NAMES: Record<string, string> = {
  AAPL: "Apple", AMD: "AMD", AMZN: "Amazon", AVGO: "Broadcom", BAC: "Bank of America", "BRK-B": "Berkshire Hathaway", COST: "Costco", CRM: "Salesforce",
  CVX: "Chevron", GOOGL: "Alphabet", GS: "Goldman Sachs", JPM: "JPMorgan", KO: "Coca-Cola", LLY: "Eli Lilly", META: "Meta", MS: "Morgan Stanley",
  MSFT: "Microsoft", NFLX: "Netflix", NVDA: "Nvidia", ORCL: "Oracle", PFE: "Pfizer", TSLA: "Tesla", UNH: "UnitedHealth", V: "Visa", WMT: "Walmart", XOM: "Exxon Mobil",
};

export const CURVE = [
  ["DGS1MO", "1 month", 1 / 12], ["DGS3MO", "3 month", 0.25], ["DGS6MO", "6 month", 0.5], ["DGS1", "1 year", 1], ["DGS2", "2 year", 2], ["DGS3", "3 year", 3],
  ["DGS5", "5 year", 5], ["DGS7", "7 year", 7], ["DGS10", "10 year", 10], ["DGS20", "20 year", 20], ["DGS30", "30 year", 30],
] as const;
// Yahoo's yield indices, used when FRED has not published the session yet (FRED posts a day later).
const YIELDS_Y: Record<string, string> = { DGS3MO: "^IRX", DGS5: "^FVX", DGS10: "^TNX", DGS30: "^TYX" };

export interface Fact {
  sym: string; n: string; g: string; dp: number;
  d: string; close: number; prev: number; chg: number; // chg in %
  ma50: number | null; ma200: number | null; hi52: number; lo52: number;
  newHi: boolean; newLo: boolean; streak: number; // + sessions up in a row, − down, ending today
  m1: number | null; // % over the past month (21 sessions)
  rets: number[]; // the last 61 daily returns
  dated: Record<string, number>; // the same, by date (for correlations across markets)
}

export interface Pack {
  date: string; // the US session
  made: string;
  f: Record<string, Fact>;
  watch: { t: string; chg: number; close: number }[];
  curve: { id: string; n: string; y: number; v: number; chg: number | null }[];
  curveDate: string; curvePrev: string; curveFrom: "FRED" | "Yahoo";
  be: { be10?: [number, number]; be5?: [number, number]; tips10?: [number, number] }; // [level, change in bp]
}

const DAY = 864e5;
const isoD = (t: number) => new Date(t).toISOString().slice(0, 10);

function fact(inst: Inst, closes: Map<string, number>, date: string): Fact | null {
  const days = [...closes.keys()].filter((d) => d <= date).sort();
  if (days.length < 30) return null;
  const last = days[days.length - 1];
  // An instrument whose market was shut on the session shows its own last close (a local holiday);
  // one more than 5 days stale is left out.
  if (Date.parse(date) - Date.parse(last) > 5 * DAY) return null;
  const v = days.map((d) => closes.get(d)!), n = v.length, close = v[n - 1], prev = v[n - 2];
  const avg = (k: number) => (n >= k ? v.slice(-k).reduce((a, b) => a + b, 0) / k : null);
  const yr = v.slice(-252, -1);
  const hi52 = Math.max(...yr, close), lo52 = Math.min(...yr, close);
  let streak = 0;
  for (let i = n - 1; i > 0; i--) {
    const up = v[i] > v[i - 1];
    if (v[i] === v[i - 1]) break;
    if (streak === 0) streak = up ? 1 : -1;
    else if ((streak > 0) === up) streak += up ? 1 : -1;
    else break;
  }
  const rets: number[] = [], dated: Record<string, number> = {};
  for (let i = Math.max(1, n - 61); i < n; i++) { rets.push(v[i] / v[i - 1] - 1); dated[days[i]] = v[i] / v[i - 1] - 1; }
  return {
    sym: inst.sym, n: inst.n, g: inst.g, dp: inst.dp ?? 2, d: last, close, prev, chg: (close / prev - 1) * 100,
    ma50: avg(50), ma200: avg(200), hi52, lo52, newHi: yr.length > 200 && close > Math.max(...yr), newLo: yr.length > 200 && close < Math.min(...yr),
    streak, m1: n > 22 ? (close / v[n - 22] - 1) * 100 : null, rets, dated,
  };
}

/** The latest US session Yahoo has closed (New York time), or the given one. */
export async function buildPack(date?: string): Promise<Pack> {
  const from = Math.floor((Date.now() - 420 * DAY) / 1000);
  const spx = (await yahooChart("^GSPC", from)).closes;
  const sessions = [...spx.keys()].sort();
  const nyNow = new Date().toLocaleString("en-CA", { timeZone: "America/New_York", hour12: false });
  const nyDay = nyNow.slice(0, 10), nyHour = +nyNow.slice(12, 14);
  // today's bar is the close only after 16:00 New York time
  const closed = sessions.filter((d) => d < nyDay || (d === nyDay && nyHour >= 17));
  const day = date ?? closed[closed.length - 1];
  if (!closed.includes(day)) throw new Error(`no closed US session on ${day}`);

  const f: Record<string, Fact> = {};
  const fs = fact({ sym: "^GSPC", n: "S&P 500", g: "us" }, spx, day);
  if (fs) f["^GSPC"] = fs;
  for (const inst of INSTRUMENTS) {
    if (inst.sym === "^GSPC") continue;
    try {
      const x = fact(inst, (await yahooChart(inst.sym, from)).closes, day);
      if (x) f[inst.sym] = x;
    } catch (e) {
      console.warn(`  ${inst.sym}: ${(e as Error).message}`);
    }
  }
  const watch: Pack["watch"] = [];
  for (const t of WATCHLIST) {
    try {
      const x = fact({ sym: t, n: t, g: "watch" }, (await yahooChart(t, from)).closes, day);
      if (x && x.d === day) watch.push({ t, chg: x.chg, close: x.close });
    } catch (e) {
      console.warn(`  ${t}: ${(e as Error).message}`);
    }
  }

  // The curve: FRED when it has the session, else Yahoo's four yield indices.
  let curve: Pack["curve"] = [], curveDate = day, curvePrev = "", curveFrom: Pack["curveFrom"] = "FRED";
  const be: Pack["be"] = {};
  try {
    const start = isoD(Date.parse(day) - 20 * DAY);
    const series = await Promise.all(CURVE.map(([id]) => fredMap(id, { start })));
    const has = series[8].has(day);
    if (!has) throw new Error("FRED has not published the session yet");
    const dates = [...series[8].keys()].filter((d) => d <= day).sort();
    curvePrev = dates[dates.length - 2];
    curve = CURVE.map(([id, n, y], i) => {
      const v = series[i].get(day), p = series[i].get(curvePrev);
      return v == null ? null : { id, n, y, v, chg: p == null ? null : Math.round((v - p) * 100) };
    }).filter(Boolean) as Pack["curve"];
    for (const [k, id] of [["be10", "T10YIE"], ["be5", "T5YIE"], ["tips10", "DFII10"]] as const) {
      const m = await fredMap(id, { start });
      const v = m.get(day), p = m.get(curvePrev);
      if (v != null && p != null) be[k] = [v, Math.round((v - p) * 100)];
    }
  } catch (e) {
    curveFrom = "Yahoo";
    curve = [];
    for (const [id, n, y] of CURVE) {
      const ys = YIELDS_Y[id];
      if (!ys) continue;
      try {
        const x = fact({ sym: ys, n, g: "y" }, (await yahooChart(ys, from)).closes, day);
        if (x && x.d === day) { curve.push({ id, n, y, v: x.close, chg: Math.round((x.close - x.prev) * 100) }); curvePrev = isoD(Date.parse(day) - DAY); }
      } catch {}
    }
    // the previous session, as Yahoo has it
    curvePrev = sessions[sessions.indexOf(day) - 1];
  }
  return { date: day, made: new Date().toISOString(), f, watch, curve, curveDate, curvePrev, curveFrom, be };
}
