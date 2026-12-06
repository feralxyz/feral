// fx: the FX page's currencies table, globe and charts.
//   Closes: Yahoo Finance (free chart API), two years of each pair, six decimals; a date is kept when
//   any pair traded, a pair with no close that day is null.
//   Moves (3 dp, %): from each pair's own last close, against the close a day, a calendar week and a
//   calendar month before (or the last before that), and the last close of the previous year.
//   Rates: OECD 3-month interbank rates, monthly, each country's latest month (3 dp).
// The daily written analyses (fx/<date>/) are not touched.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, monthName, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { yahooDaily } from "../yahoo";
import meta from "./meta.json";

export interface Pair {
  key: string;
  name: string;
  quote: string;
  dec: number;
  group: string;
  ccy: string | null;
  inv: boolean;
}
export interface Hist {
  dates: string[];
  series: Record<string, (number | null)[]>;
}
export type Rates = Record<string, { rate: number; month: string }>;

const PAIRS = meta.pairs as Pair[];
const GROUPS: [string, string][] = [
  ["dollar", "The dollar"],
  ["major", "G10 majors"],
  ["emea", "Europe, the Middle East and Africa"],
  ["asia", "Asia"],
  ["latam", "Latin America"],
];
/** OECD area of each currency's 3-month rate. */
const AREA: Record<string, string[]> = {
  USD: ["USA"], EUR: ["EA20", "EA19", "EA"], JPY: ["JPN"], GBP: ["GBR"], CHF: ["CHE"], CAD: ["CAN"], AUD: ["AUS"], NZD: ["NZL"],
  SEK: ["SWE"], NOK: ["NOR"], DKK: ["DNK"], PLN: ["POL"], CZK: ["CZE"], HUF: ["HUN"], RON: ["ROU"], TRY: ["TUR"], ILS: ["ISR"],
  ZAR: ["ZAF"], CNY: ["CHN"], INR: ["IND"], KRW: ["KOR"], IDR: ["IDN"], MXN: ["MEX"], BRL: ["BRA"], CLP: ["CHL"], COP: ["COL"],
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const r2 = (v: number) => Number(v.toFixed(2)); // as the old page rounded (−0.395 → −0.40)
const symOf = (key: string) => (key === "dxy" ? "DX-Y.NYB" : `${key.toUpperCase()}=X`);

/** Index of the last date on or before `d` where the series has a value. */
function onOrBefore(h: Hist, s: (number | null)[], d: string, from = h.dates.length - 1) {
  let i = from;
  while (i >= 0 && (h.dates[i] > d || s[i] == null)) i--;
  return i;
}
const monthBack = (d: string) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - 1);
  return iso(t.getTime());
};

export function movesOf(h: Hist, key: string) {
  const s = h.series[key];
  const L = onOrBefore(h, s, "9999");
  const last = h.dates[L];
  const pct = (i: number) => (i >= 0 ? (s[L]! / s[i]! - 1) * 100 : null);
  const raw = {
    d1: pct(onOrBefore(h, s, "9999", L - 1)),
    w1: pct(onOrBefore(h, s, iso(T(last) - 7 * DAY))),
    m1: pct(onOrBefore(h, s, monthBack(last))),
    ytd: pct(onOrBefore(h, s, `${Number(last.slice(0, 4)) - 1}-12-31`)),
  };
  const m = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v == null ? null : r3(v)])) as typeof raw;
  return { L, last: s[L]!, m, raw };
}

const mv = (v: number | null) => {
  if (v == null) return "n/a";
  const r = r2(v);
  if (r === 0) return "0.00%";
  return `<span class="mv mv--${r > 0 ? "up" : "down"}">${r > 0 ? "+" : MINUS}${Math.abs(r).toFixed(2)}%</span>`;
};

const fixed = (v: number, dec: number) => v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** `raw`: the same closes unrounded, for the moves and last closes (the page stores six decimals). */
export function fxParts(h: Hist, rates: Rates, raw: Hist = h): Part[] {
  const mv3 = Object.fromEntries(PAIRS.map((p) => [p.key, movesOf(raw, p.key)]));
  const moves = Object.fromEntries(PAIRS.map((p) => [p.key, mv3[p.key].m]));
  const latest = PAIRS.map((p) => raw.dates[mv3[p.key].L]).sort().at(-1)!;

  // The table.
  const row = (p: Pair) => {
    const x = mv3[p.key];
    const cells = (["d1", "w1", "m1", "ytd"] as const).map((k, i) => `<td class="num" data-label="${["Day", "Week", "Month", "Year to date"][i]}">${mv(x.m[k])}</td>`).join("");
    return `<tr id="fx-row-${p.key}"><th scope="row">${p.key === "dxy" ? "Dollar index (DXY)" : p.name}<span>${p.quote}</span></th><td class="num" data-label="Last">${fixed(x.last, p.dec)}</td>${cells}</tr>`;
  };
  const table = GROUPS.map(([g, label]) => `<tbody><tr class="fx-tab__group"><th scope="rowgroup" colspan="6">${label}</th></tr>${PAIRS.filter((p) => p.group === g).map(row).join("")}</tbody>`).join("");

  // The globe: each currency against the dollar (the dollar index as itself).
  const place = meta.place as Record<string, Record<string, unknown>>;
  const markets = (meta.globeOrder as string[]).map((key) => {
    const p = PAIRS.find((x) => x.key === key)!;
    const x = mv3[key];
    const ref = key === "dxy";
    // The dollar index as stored; a USD/xxx pair turned round from its unrounded move.
    const c = (k: "d1" | "w1" | "m1" | "ytd") => {
      const v = x.m[k], raw = x.raw[k];
      return v == null || raw == null ? null : ref ? v : p.inv ? r2((1 / (1 + raw / 100) - 1) * 100) : r2(v);
    };
    const d1 = c("d1");
    return {
      iso: key,
      ...place[key],
      index: `${p.name} ${fixed(x.last, p.dec)}`,
      d1,
      rows: [["Day", d1, 2], ["Week", c("w1"), 2], ["Month", c("m1"), 1], ["Year", c("ytd"), 1]],
    };
  });

  // Rates note.
  const us = rates.USD;
  const missing = [...new Set(PAIRS.filter((p) => p.ccy && !rates[p.ccy]).map((p) => p.ccy!))];
  const fxData = { pairs: PAIRS, hist: h, moves, rates };

  return [
    { from: '<div class="wm-globe" hidden>', to: '"links":', html: `<div class="wm-globe" hidden>\n        <canvas class="wm-globe__gl" aria-hidden="true"></canvas>\n        <canvas class="wm-globe__top" role="img" aria-label="The Earth, turning, with each country coloured for its currency's last session against the dollar. Every figure is in the table below."></canvas>\n        <p class="visually-hidden wm-globe__read" aria-live="polite"></p><p class="visually-hidden wm-globe__stats"></p>\n        <script type="application/json">{"markets":${asJsonScript(markets)},"links":` },
    { from: '"asof":"', to: '"goto"', html: `"asof":"${latest}","goto"` },
    { from: '<table class="fx-tab"><caption', to: "</table>", html: `<table class="fx-tab"><caption class="visually-hidden">The dollar index, the G10 majors and thirty more pairs, by region</caption><thead><tr><th scope="col">Pair</th><th scope="col" class="num">Last</th><th scope="col" class="num">Day</th><th scope="col" class="num">Week</th><th scope="col" class="num">Month</th><th scope="col" class="num">Year to date</th></tr></thead>${table}</table>` },
    { from: "a rise in EUR/USD a stronger euro), latest close ", to: "</p>", html: `a rise in EUR/USD a stronger euro), latest close ${dayName(latest)}; a pair whose market was shut shows its own last close. Yahoo Finance, refreshed every 2 hours.</p>` },
    {
      from: '<p class="fx-src">Rates: OECD',
      to: "</p>",
      html: `<p class="fx-src">Rates: OECD, 3-month interbank rates, monthly; the US at ${us.rate.toFixed(2)}% (${monthName(`${us.month}-01`)}), each currency at its own latest month.${missing.length ? ` No OECD figure for ${missing.join(", ")}: left off.` : ""} Moves: Yahoo Finance closes.</p>`,
    },
    { from: '<script type="application/json" id="fx-data">', to: "</script>", html: `<script type="application/json" id="fx-data">${asJsonScript(fxData)}</script>` },
  ];
}

/** OECD 3-month interbank rates, latest month for each currency; the last good set if OECD is down. */
async function oecdRates(): Promise<Rates> {
  const file = join(DATA_DIR, "pages", "fx-rates.json");
  try {
    const from = iso(Date.now() - 400 * DAY).slice(0, 7);
    const res = await fetch(`https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_FINMARK/.M.IR3TIB.PA.....?startPeriod=${from}&format=csv`, {
      headers: { Accept: "text/csv" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`OECD ${res.status}`);
    const lines = (await res.text()).trim().split(/\r?\n/);
    const head = lines[0].split(",");
    const [ai, ti, vi] = ["REF_AREA", "TIME_PERIOD", "OBS_VALUE"].map((c) => head.indexOf(c));
    const latest = new Map<string, { month: string; rate: number }>();
    for (const l of lines.slice(1)) {
      const c = l.split(",");
      const v = Number(c[vi]);
      if (!c[vi] || !Number.isFinite(v)) continue;
      const cur = latest.get(c[ai]);
      if (!cur || c[ti] > cur.month) latest.set(c[ai], { month: c[ti], rate: v });
    }
    const out: Rates = {};
    for (const [ccy, areas] of Object.entries(AREA)) {
      const a = areas.find((x) => latest.has(x));
      if (a) out[ccy] = { rate: r3(latest.get(a)!.rate), month: latest.get(a)!.month };
    }
    if (!out.USD) throw new Error("OECD: no US rate");
    mkdirSync(join(DATA_DIR, "pages"), { recursive: true });
    writeFileSync(file, JSON.stringify(out));
    return out;
  } catch (e) {
    if (existsSync(file)) {
      console.log(`  ${(e as Error).message}; using the last OECD rates`);
      return JSON.parse(readFileSync(file, "utf8"));
    }
    throw e;
  }
}

/** Two years of closes for every pair (unrounded) and the OECD rates. */
export async function fxData(t = Date.now()) {
  const from = Math.floor((t - 2 * 366 * DAY) / 1000);
  const got = new Map<string, Map<string, number>>();
  for (const p of PAIRS) got.set(p.key, await yahooDaily(symOf(p.key), from));
  const all = new Set<string>();
  for (const m of got.values()) for (const d of m.keys()) if (new Date(T(d)).getUTCDay() % 6) all.add(d); // weekdays only
  const sorted = [...all].sort();
  const lastDay = sorted.at(-1)!;
  const start = `${Number(lastDay.slice(0, 4)) - 2}${lastDay.slice(4)}`;
  const dates = sorted.filter((d) => d >= start);
  const raw: Hist = { dates, series: Object.fromEntries(PAIRS.map((p) => [p.key, dates.map((d) => got.get(p.key)!.get(d) ?? null)])) };
  return { raw, rates: await oecdRates(), pairs: PAIRS };
}

export async function fxBuild() {
  const t = Date.now();
  const { raw, rates } = await fxData(t);
  const series = Object.fromEntries(Object.entries(raw.series).map(([k, v]) => [k, v.map((x) => (x == null ? null : Math.round(x * 1e6) / 1e6))]));
  return { t, parts: fxParts({ dates: raw.dates, series }, rates, raw) };
}

export const fxPage: PageBuilder = { key: "fx", everyMs: 2 * 3600_000, build: fxBuild };
