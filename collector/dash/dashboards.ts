// dashboards/*: eight of the nine dashboards, rebuilt from Yahoo Finance and FRED.
//   Each one: the chart data (dd-data), the "as of" day, the date picker's bounds and the aside.
//   Watchlist breadth is left as it is: it counts the watchlist as each written close note recorded it.

import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, monthName, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { fred } from "../fred";
import { yahooDaily } from "../yahoo";

type S = Map<string, number>;
const monthBack = (d: string, n = 1) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};
const short = (d: string) => dayName(d).replace(/ \d{4}$/, "");
const commas = (v: number, dp: number) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const rnd = (v: number, dp: number) => Number(v.toFixed(dp));
const fx6 = (v: number) => rnd(v, 4);
const signed = (v: number, dp: number, unit = "") => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(dp)}${unit}`;
};
const mvSpan = (v: number, dp: number, unit = "") => {
  const r = Number(v.toFixed(dp));
  return r === 0 ? `${Math.abs(r).toFixed(dp)}${unit}` : `<span class="mv mv--${r > 0 ? "up" : "down"}">${signed(v, dp, unit)}</span>`;
};
const kpi = (name: string, level: string, chg: string) => `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;
const esc = (s: string) => s.replace(/&/g, "&amp;");
const etToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

/** The last value on or before `d`: [date, value]. */
function at(s: S, d: string): [string, number] | null {
  let best: [string, number] | null = null;
  for (const [k, v] of s) if (k <= d && (!best || k > best[0])) best = [k, v];
  return best;
}
const lastOf = (s: S) => at(s, "9999")!;
const prevOf = (s: S, d: string) => at(s, iso(T(d) - DAY));

async function yahooAll(list: [string, string][], years = 2.2): Promise<Map<string, S>> {
  const from = Math.floor((Date.now() - years * 366 * DAY) / 1000);
  const out = new Map<string, S>();
  for (const [name, sym] of list) out.set(name, await yahooDaily(sym, from));
  return out;
}

/** The common parts: dd-data, the "as of" day, the date picker and the aside. */
function commonParts(title: string, asof: string, min: string, max: string, data: unknown, aside: string, src: string): Part[] {
  return [
    { from: `data-title="${title}" data-asof="`, to: '"', html: `data-title="${title}" data-asof="${asof}"` },
    { from: '<input id="dd-from" type="date"', to: ">", html: `<input id="dd-from" type="date" min="${min}" max="${max}">` },
    { from: '<script type="application/json" id="dd-data">', to: "</script>", html: `<script type="application/json" id="dd-data">${asJsonScript(data)}</script>` },
    { from: '<ul class="kpi">', to: "</aside>", html: `<ul class="kpi">${aside}</ul><p class="report__src">${src}</p></aside>` },
  ];
}

// ---------------------------------------------------------------- "perf": bars of each one's move

interface PerfCfg {
  key: string;
  title: string;
  shown: number; // the first n are the bars
  list: [string, string, number?][]; // name, Yahoo symbol, sign (−1 flips a pair quoted against the dollar)
  round: (v: number) => number;
  dates: "weekdays" | "any" | "first"; // which days the history keeps
  src: string;
}

function perfBuilder(c: PerfCfg): PageBuilder {
  return {
    key: `dashboards/${c.key}`,
    everyMs: 2 * 3600_000,
    async build() {
      const t = Date.now();
      const got = await yahooAll(c.list.map(([n, s]) => [n, s]));
      const today = etToday();
      for (const s of got.values()) for (const d of [...s.keys()]) if (d >= today) s.delete(d); // a session still trading is left out
      const all = new Set<string>();
      if (c.dates === "first") got.get(c.list[0][0])!.forEach((_, d) => all.add(d));
      else got.forEach((s) => s.forEach((_, d) => (c.dates === "any" || new Date(T(d)).getUTCDay() % 6) && all.add(d)));
      const sorted = [...all].sort();
      const end = sorted.at(-1)!;
      const dates = sorted.filter((d) => (c.dates === "first" ? d > `${Number(end.slice(0, 4)) - 2}${end.slice(4)}` : d >= `${Number(end.slice(0, 4)) - 2}${end.slice(4)}`));
      const sign = c.list.map(([, , s]) => s ?? 1);
      const series = c.list.map(([name], i) => ({ name, values: dates.map((d) => (got.get(name)!.has(d) ? c.round(got.get(name)!.get(d)!) : null)), on: i < c.shown }));
      const ranges: Record<string, { values: (number | null)[]; from: string[]; to: string[] }> = {};
      for (const [label, back] of [["1D", 0], ["1M", 1], ["3M", 3], ["6M", 6], ["1Y", 12]] as const) {
        const r = { values: [] as (number | null)[], from: [] as string[], to: [] as string[] };
        c.list.slice(0, c.shown).forEach(([name], i) => {
          const s = got.get(name)!;
          const [to, v] = lastOf(s);
          const f = back === 0 ? prevOf(s, to) : at(s, monthBack(to, back));
          r.values.push(f ? rnd((v / f[1] - 1) * 100 * sign[i], 3) : null);
          r.from.push(f?.[0] ?? "");
          r.to.push(to);
        });
        ranges[label] = r;
      }
      const data: Record<string, unknown> = { kind: "perf", names: c.list.slice(0, c.shown).map((x) => x[0]), ranges, hist: { dates, series, ...(c.key === "fx-majors" ? { sign } : {}) } };
      if (c.key === "fx-majors") data.sign = true;
      const asof = ranges["1D"].to.sort().at(-1)!;
      const order = ranges["1D"].values.map((v, i) => [i, v ?? -1e9] as [number, number]).sort((a, b) => b[1] - a[1]);
      const aside = order.map(([i]) => kpi(esc(c.list[i][0]), mvSpan(ranges["1D"].values[i] ?? 0, 2, "%"), "on the day")).join("");
      return { t, parts: commonParts(c.title, dayName(asof), dates[0], dates.at(-1)!, data, aside, `${c.src}${dayName(asof)}.`) };
    },
  };
}

export const fxMajors = perfBuilder({
  key: "fx-majors", title: "FX majors", shown: 6, round: fx6, dates: "weekdays", src: "Yahoo Finance, ",
  list: [
    ["Euro", "EURUSD=X", -1], ["Japanese yen", "USDJPY=X", 1], ["Pound", "GBPUSD=X", -1], ["Swiss franc", "USDCHF=X", 1], ["Canadian dollar", "USDCAD=X", 1],
    ["Australian dollar", "AUDUSD=X", -1], ["New Zealand dollar", "NZDUSD=X", -1], ["Swedish krona", "USDSEK=X", 1], ["Norwegian krone", "USDNOK=X", 1],
    ["Chinese yuan", "USDCNY=X", 1], ["Mexican peso", "USDMXN=X", 1], ["Indian rupee", "USDINR=X", 1], ["Brazilian real", "USDBRL=X", 1], ["Korean won", "USDKRW=X", 1],
    ["South African rand", "USDZAR=X", 1], ["Dollar index (DXY)", "DX-Y.NYB", 1],
  ],
});
export const globalIndices = perfBuilder({
  key: "global-indices", title: "Global indices", shown: 8, round: (v) => rnd(v, 2), dates: "weekdays", src: "Yahoo Finance, local closes, ",
  list: [
    ["S&P 500", "^GSPC"], ["Euro Stoxx 50", "^STOXX50E"], ["DAX 40", "^GDAXI"], ["FTSE 100", "^FTSE"], ["Nikkei 225", "^N225"], ["Hang Seng", "^HSI"], ["Bovespa", "^BVSP"],
    ["S&P/TSX", "^GSPTSE"], ["Nasdaq 100", "^NDX"], ["Russell 2000", "^RUT"], ["CAC 40", "^FCHI"], ["IBEX 35", "^IBEX"], ["FTSE MIB", "FTSEMIB.MI"], ["SMI", "^SSMI"],
    ["KOSPI", "^KS11"], ["TAIEX", "^TWII"], ["Nifty 50", "^NSEI"], ["S&P/ASX 200", "^AXJO"], ["Shanghai Composite", "000001.SS"], ["IPC Mexico", "^MXX"],
  ],
});
export const sectorHeatmap = perfBuilder({
  key: "sector-heatmap", title: "Sector heatmap", shown: 11, round: (v) => rnd(v, 2), dates: "first", src: "Yahoo Finance, sector ETFs, ",
  list: [
    ["Technology", "XLK"], ["Financials", "XLF"], ["Health care", "XLV"], ["Cons. discretionary", "XLY"], ["Cons. staples", "XLP"], ["Energy", "XLE"], ["Industrials", "XLI"],
    ["Materials", "XLB"], ["Real estate", "XLRE"], ["Utilities", "XLU"], ["Communications", "XLC"], ["S&P 500 (SPY)", "SPY"],
  ],
});

// ---------------------------------------------------------------- "lines": commodities and credit

export const commodities: PageBuilder = {
  key: "dashboards/commodities",
  everyMs: 2 * 3600_000,
  async build() {
    const t = Date.now();
    const list: [string, string, number][] = [["WTI crude", "CL=F", 2], ["Gold", "GC=F", 1], ["Brent crude", "BZ=F", 2], ["Natural gas", "NG=F", 3], ["Silver", "SI=F", 2], ["Copper", "HG=F", 3], ["Platinum", "PL=F", 1], ["Corn", "ZC=F", 2], ["Wheat", "ZW=F", 2]];
    const got = await yahooAll(list.map(([n, s]) => [n, s]));
    const today = etToday();
    for (const s of got.values()) for (const d of [...s.keys()]) if (d >= today) s.delete(d);
    const wti = got.get("WTI crude")!;
    const end = lastOf(wti)[0];
    const dates = [...wti.keys()].filter((d) => d >= `${Number(end.slice(0, 4)) - 2}${end.slice(4)}` && got.get("Gold")!.has(d) && new Date(T(d)).getUTCDay() % 6 !== 0).sort();
    const series = list.map(([name, , dec], i) => ({ name, ...(i === 0 ? { style: "line" } : i === 1 ? { style: "dash" } : {}), values: dates.map((d) => { const v = at(got.get(name)!, d); return v ? rnd(v[1], dec) : null; }), dec, on: i < 2 }));
    const data = { kind: "lines", rebase: true, dates, ranges: ["1M", "3M", "6M", "1Y", "2Y"], series };
    const last = dates.at(-1)!;
    const aside = list.slice(0, 2).map(([name, , dec]) => {
      const s = got.get(name)!;
      const v = at(s, last)!, p = prevOf(s, v[0])!, y = at(s, monthBack(v[0], 12))!;
      return kpi(name, commas(rnd(v[1], dec), dec), `${mvSpan((v[1] / p[1] - 1) * 100, 2, "%")} on the day`) + kpi(`${name}, 1 year`, mvSpan((v[1] / y[1] - 1) * 100, 2, "%"), `since ${short(y[0])}`);
    }).join("");
    return { t, parts: commonParts("Commodities", dayName(last), dates[0], last, data, aside, `Futures, Yahoo Finance, ${dayName(last)}.`) };
  },
};

export const creditSpreads: PageBuilder = {
  key: "dashboards/credit-spreads",
  everyMs: 6 * 3600_000,
  async build() {
    const t = Date.now();
    const list: [string, string][] = [["High yield", "BAMLH0A0HYM2"], ["Investment grade", "BAMLC0A0CM"], ["BBB corporate", "BAMLC0A4CBBB"], ["BB high yield", "BAMLH0A1HYBB"], ["CCC and lower", "BAMLH0A3HYC"], ["Euro high yield", "BAMLHE00EHYIOAS"], ["Emerging markets corporate", "BAMLEMCBPIOAS"]];
    const got = new Map<string, S>();
    const start = monthBack(iso(t), 26);
    for (const [name, id] of list) got.set(name, new Map(await fred(id, { start })));
    const hy = got.get("High yield")!;
    const end = lastOf(hy)[0];
    const from = monthBack(etToday(), 25);
    const ig = got.get("Investment grade")!;
    const dates = [...hy.keys()].filter((d) => d > from && ig.has(d)).sort();
    const series = list.map(([name], i) => ({ name, ...(i === 0 ? { style: "line" } : i === 1 ? { style: "dash" } : {}), values: dates.map((d) => (got.get(name)!.has(d) ? rnd(got.get(name)!.get(d)!, 2) : null)), ...(i === 1 ? { area: true } : {}), on: i < 2 }));
    const data = { kind: "lines", dates, ranges: ["1M", "3M", "6M", "1Y", "2Y"], series, unit: "%", dec: 2 };
    const aside = list.slice(0, 2).map(([name]) => {
      const s = got.get(name)!;
      const [d, v] = lastOf(s), m = at(s, monthBack(d))!;
      return kpi(name, `${v.toFixed(2)}%`, `${mvSpan((v - m[1]) * 100, 0, "bp")} since ${short(m[0])}`);
    }).join("");
    return { t, parts: commonParts("Credit spreads", dayName(end), dates[0], end, data, aside, `ICE BofA, FRED, ${dayName(end)}.`) };
  },
};

// ---------------------------------------------------------------- "curve": the VIX term structure

export const volTerm: PageBuilder = {
  key: "dashboards/volatility-term-structure",
  everyMs: 2 * 3600_000,
  async build() {
    const t = Date.now();
    const list: [string, string][] = [["9D", "^VIX9D"], ["1M", "^VIX"], ["3M", "^VIX3M"], ["6M", "^VIX6M"], ["VIX 1-day", "^VIX1D"], ["VVIX", "^VVIX"]];
    const got = await yahooAll(list);
    const today = etToday();
    for (const s of got.values()) for (const d of [...s.keys()]) if (d >= today) s.delete(d);
    const vix = got.get("1M")!;
    const end = lastOf(vix)[0];
    const dates = [...vix.keys()].filter((d) => d > `${Number(end.slice(0, 4)) - 2}${end.slice(4)}`).sort();
    const curveAt = (d: string) => list.slice(0, 4).map(([n]) => at(got.get(n)!, d)?.[1] ?? null);
    const compare: Record<string, { date: string; values: (number | null)[] }> = {};
    for (const [label, day] of [["1W", iso(T(end) - 7 * DAY)], ["1M", monthBack(end)], ["3M", monthBack(end, 3)], ["6M", monthBack(end, 6)], ["1Y", monthBack(end, 12)]] as const) {
      const d = at(vix, day)![0];
      compare[label] = { date: d, values: curveAt(d) };
    }
    const val = (n: string, d: string) => (got.get(n)!.has(d) ? rnd(got.get(n)!.get(d)!, 2) : null);
    const series = [
      ...list.map(([n], i) => ({ name: n, values: dates.map((d) => val(n, d)), on: i === 1 || i === 2 })),
      { name: "VIX less VIX 3-month", on: false, values: dates.map((d) => (got.get("1M")!.has(d) && got.get("3M")!.has(d) ? rnd(got.get("1M")!.get(d)! - got.get("3M")!.get(d)!, 2) : null)) },
    ];
    const data = { kind: "curve", labels: ["9D", "1M", "3M", "6M"], x: [9, 30, 93, 184].map(Math.sqrt), date: end, values: curveAt(end), compare, unit: "", dec: 2, hist: { dates, series } };
    const now = curveAt(end);
    const aside = ["9D", "1M", "3M", "6M"].map((l, i) => kpi(`VIX ${l}`, (now[i] ?? 0).toFixed(2), `${mvSpan((now[i] ?? 0) - (compare["1M"].values[i] ?? 0), 2)} since ${short(compare["1M"].date)}`)).join("");
    return { t, parts: commonParts("Volatility term structure", dayName(end), dates[0], end, data, aside, `Cboe, Yahoo Finance, ${dayName(end)}.`) };
  },
};

// ---------------------------------------------------------------- "matrix": cross-asset correlation

export const crossAsset: PageBuilder = {
  key: "dashboards/cross-asset-correlation",
  everyMs: 6 * 3600_000,
  async build() {
    const t = Date.now();
    const list: [string, string, string][] = [
      ["S&P 500", "^GSPC", "S&P"], ["Long Treasuries", "TLT", "TLT"], ["Dollar index", "DX-Y.NYB", "USD"], ["WTI crude", "CL=F", "WTI"], ["Gold", "GC=F", "Gold"],
      ["Nasdaq 100", "^NDX", "NDX"], ["Euro Stoxx 50", "^STOXX50E", "SX5E"], ["High yield bonds", "HYG", "HYG"], ["Euro", "EURUSD=X", "EUR"], ["Copper", "HG=F", "Cu"], ["Bitcoin", "BTC-USD", "BTC"],
    ];
    const got = await yahooAll(list.map(([n, s]) => [n, s]));
    const today = etToday();
    for (const s of got.values()) for (const d of [...s.keys()]) if (d >= today) s.delete(d);
    const end = [...got.values()].map((s) => lastOf(s)[0]).sort().at(-1)!;
    const dates: string[] = [];
    for (let d = T(`${Number(end.slice(0, 4)) - 2}${end.slice(4)}`); d <= T(end); d += DAY) dates.push(iso(d));
    const wk = (d: string) => new Date(T(d)).getUTCDay() % 6 !== 0;
    const series = list.map(([name, sym, sh], i) => ({ name, values: dates.map((d) => (got.get(name)!.has(d) && (sym === "BTC-USD" || wk(d)) ? rnd(got.get(name)!.get(d)!, 4) : null)), on: i < 5, short: sh }));
    // Log returns over the sessions all five traded.
    const five = list.slice(0, 5).map(([n]) => got.get(n)!);
    const common = [...five[0].keys()].filter((d) => five.every((s) => s.has(d))).sort();
    const windows: Record<string, { sessions: number; from: string; matrix: number[][] }> = {};
    for (const [label, n] of [["1M", 21], ["3M", 63], ["6M", 126], ["1Y", 250]] as const) {
      const ds = common.slice(-(n + 1));
      const rets = five.map((s) => ds.slice(1).map((d, k) => Math.log(s.get(d)! / s.get(ds[k])!)));
      const corr = (a: number[], b: number[]) => {
        const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length;
        let ab = 0, aa = 0, bb = 0;
        a.forEach((x, k) => ((ab += (x - ma) * (b[k] - mb)), (aa += (x - ma) ** 2), (bb += (b[k] - mb) ** 2)));
        return rnd(ab / Math.sqrt(aa * bb), 2);
      };
      windows[label] = { sessions: n, from: ds[0], matrix: rets.map((a, i) => rets.map((b, j) => (i === j ? 1 : corr(a, b)))) };
    }
    const data = { kind: "matrix", names: list.slice(0, 5).map((x) => x[0]), windows, hist: { dates, series }, short: list.slice(0, 5).map((x) => x[2]) };
    const w = windows["3M"];
    const aside = [1, 2, 3, 4].map((j) => kpi(`S&amp;P 500 and ${esc(list[j][0])}`, signed(w.matrix[0][j], 2), `${w.sessions} sessions`)).join("");
    const lastCommon = common.at(-1)!;
    return { t, parts: commonParts("Cross-asset correlation", dayName(lastCommon), dates[0], end, data, aside, `Yahoo Finance, daily returns, ${dayName(lastCommon)}.`) };
  },
};

// ---------------------------------------------------------------- "macro": inflation and payrolls

export const inflationLabour: PageBuilder = {
  key: "dashboards/inflation-and-labour",
  everyMs: 12 * 3600_000,
  async build() {
    const t = Date.now();
    const start = monthBack(iso(t), 66).slice(0, 8) + "01";
    const m = async (id: string, units: "pc1" | "chg" | "lin") => new Map(await fred(id, { start: monthBack(start, 1), units }));
    const cpi = await m("CPIAUCSL", "pc1"), core = await m("CPILFESL", "pc1"), pce = await m("PCEPI", "pc1"), cpce = await m("PCEPILFE", "pc1");
    const jobs = await m("PAYEMS", "chg"), un = await m("UNRATE", "lin");
    const lastM = [...[cpi, jobs, un].flatMap((s) => [...s.keys()])].sort().at(-1)!;
    const first = monthBack(lastM, 61);
    const dates: string[] = [];
    for (let d = first; d <= lastM; d = monthBack(d, -1)) dates.push(d);
    const v = (s: S, dp: number) => dates.map((d) => (s.has(d) ? rnd(s.get(d)!, dp) : null));
    const data = {
      kind: "macro",
      dates,
      cpi: v(cpi, 2),
      jobs: v(jobs, 0),
      measures: [
        { name: "CPI", values: v(cpi, 2), on: true },
        { name: "Core CPI", values: v(core, 2), on: false },
        { name: "PCE prices", values: v(pce, 2), on: false },
        { name: "Core PCE prices", values: v(cpce, 2), on: false },
      ],
      unrate: v(un, 1),
      ranges: ["1Y", "2Y", "5Y"],
    };
    const [cd, cv] = lastOf(cpi), cp = prevOf(cpi, cd)!;
    const [jd, jv] = lastOf(jobs);
    const j3 = [...jobs].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-3).map((x) => x[1]);
    const avg3 = j3.reduce((a, b) => a + b, 0) / j3.length;
    const aside = [
      kpi("Inflation, y/y", `${cv.toFixed(1)}%`, monthName(cd)),
      kpi("Month before", `${cp[1].toFixed(1)}%`, monthName(cp[0])),
      kpi("Payrolls", mvSpan(jv, 0, "k"), monthName(jd)),
      kpi("3-month average", mvSpan(avg3, 0, "k"), `to ${monthName(jd)}`),
    ].join("");
    return { t, parts: commonParts("Inflation and labour", monthName(lastM), dates[0], lastM, data, aside, `BLS, FRED, ${monthName(lastM)}.`) };
  },
};

export const DASHBOARDS: PageBuilder[] = [fxMajors, globalIndices, sectorHeatmap, commodities, creditSpreads, volTerm, crossAsset, inflationLabour];
