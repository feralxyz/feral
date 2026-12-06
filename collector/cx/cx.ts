// Live markets "Connections" data (window.FERAL_CX, served as /hedge-fund-data/cx.js).
// The subjects, their groups and which rows they show are kept from the file as copied
// (collector/cx/template.js); every figure is recomputed from the Hedge Fund Data detail data
// the collector keeps in collector/data/details/. A row whose source is gone (a settled prediction
// market) is replaced by the series' next market where there is one, else dropped.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const DET = join(import.meta.dir, "..", "data", "details");
export const CX_TEMPLATE = join(import.meta.dir, "template.js"); // the file as copied (5 Dec 2026)
export const CX_PUBLIC = join(ROOT, "public", "hedge-fund-data", "cx.js");

type Row = Record<string, any>;
const j = (n: string) => (existsSync(join(DET, n + ".json")) ? JSON.parse(readFileSync(join(DET, n + ".json"), "utf8")) : null);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;
const sgn = (v: number, dp = 0) => `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(dp)}`;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(Date.parse(d) + n * 864e5);
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const ma7 = (t: number[], n: number, dp: number) => { const out: number[] = []; for (let i = t.length - n; i < t.length; i++) out.push(+avg(t.slice(Math.max(0, i - 6), i + 1)).toFixed(dp)); return out; };

export function parseCx(js: string) {
  return JSON.parse(js.slice(js.indexOf("=") + 1).trim().replace(/;\s*$/, ""));
}

// ---- one updater per source ----

function shipsRow(r: Row, ships: any): Row | null {
  const name = r.l.replace(/, transits$/, "");
  const cp = ships?.PW?.cp.find((c: any) => c.name === name);
  if (!cp) return r;
  const t: number[] = cp.t, a7 = avg(t.slice(-7)), prev = avg(t.slice(-14, -7)), base = avg(t.slice(0, -7));
  const hm = (a7 / base - 1) * 100;
  return { ...r, sub: `${Math.round(avg(cp.tk.slice(-7)))} of them tankers`, v: `${Math.round(a7).toLocaleString("en-US")} a day`,
    c: prev ? r1((a7 / prev - 1) * 100) : null, h: `${sgn(hm)}% on its year's average`, hm, flag: Math.abs(hm) >= 20,
    s: ma7(t, 90, 1), d: ships.PW.dates[1] };
}

function attentionRow(r: Row, at: any): Row | null {
  const name = r.l.replace(/, Wikipedia readers$/, "");
  const a = at?.arts.find((x: any) => x.n === name);
  if (!a) return r;
  let n = a.v.length; while (n && a.v[n - 1] == null) n--; // the latest day may not be in yet
  const v: number[] = a.v.slice(0, n).map((x: number | null) => x ?? 0), last = v[n - 1], ratio = last / median(v.slice(-61, -1));
  return { ...r, v: last.toLocaleString("en-US"), c: r1((last / v[n - 2] - 1) * 100), h: `${ratio.toFixed(1)} times its normal day`,
    flag: ratio >= 2, s: ma7(v, 90, 1), d: addDays(a.f, n - 1) };
}

function positioningRow(r: Row, p: any): Row | null {
  if (!p) return r;
  if (r.l.endsWith(", speculators")) {
    const c = p.cot.find((x: any) => x.n === r.l.replace(/, speculators$/, ""));
    if (!c) return r;
    const w = c.w, last = w[w.length - 1], prev = w[w.length - 2];
    return { ...r, v: `net ${last[4] < 0 ? "short" : "long"} ${Math.abs(last[4]).toFixed(1)}% of OI`, c: last[3] - prev[3],
      h: `above ${c.p}% of weeks, 3 years`, flag: c.p <= 10 || c.p >= 90, s: w.slice(-52).map((x: any) => r2(x[4])), d: last[0] };
  }
  const tk = r.tk ?? SHORT_NAMES[r.l.replace(/, sold short$/, "").replace(/, the .*$/, "")];
  const s = tk && p.sh[tk];
  if (!s?.r) return r;
  const rs: number[] = s.r, last = rs[rs.length - 1];
  return { ...r, v: `${Math.round(last)}%`, c: r1(last - rs[rs.length - 2]), h: `its 30-session average is ${Math.round(s.a)}%`,
    flag: Math.abs(last - s.a) >= 10, s: rs.slice(-30), d: p.dates[p.dates.length - 1] };
}

const SHORT_NAMES: Record<string, string> = {
  SPY: "SPY", QQQ: "QQQ", TLT: "TLT", IBIT: "IBIT", Strategy: "MSTR", Nvidia: "NVDA", TSMC: "TSM", AMD: "AMD", Broadcom: "AVGO",
  Intel: "INTC", Micron: "MU", Apple: "AAPL", Microsoft: "MSFT", Alphabet: "GOOGL", Amazon: "AMZN", Meta: "META", Tesla: "TSLA",
  ExxonMobil: "XOM", Chevron: "CVX", ConocoPhillips: "COP", Occidental: "OXY", Shell: "SHEL", BP: "BP",
};

const GRIDS: Record<string, string> = { "Lower 48 grid": "US48", "Texas grid": "ERCO", "Mid-Atlantic grid": "PJM", "Mid-Atlantic grid, with northern Virginia": "PJM" };

function powerRow(r: Row, pw: any): Row | null {
  if (!pw) return r;
  if (r.l === "US air passengers") {
    const days = Object.keys(pw.pax).sort(), vals = days.map((d) => pw.pax[d]), n = vals.length;
    const a7 = avg(vals.slice(-7)), y = avg(vals.slice(n - 7 - 364, n - 364));
    return { ...r, v: `${(a7 / 1e6).toFixed(2)}m a day`, c: r1((a7 / y - 1) * 100), h: `the same week a year ago: ${(y / 1e6).toFixed(2)}m a day`,
      flag: false, s: ma7(vals, 90, 1), d: days[n - 1] };
  }
  const g = pw.grids.find((x: any) => x.code === GRIDS[r.l.replace(/, demand$/, "")]);
  if (!g) return r;
  const m: number[] = g.mwh, n = m.length, a7 = avg(m.slice(-7)), y = avg(m.slice(n - 7 - 364, n - 364)), base = avg(m.slice(0, -7));
  const hm = (a7 / base - 1) * 100;
  return { ...r, v: `${(a7 / 1e6).toFixed(2)} TWh a day`, c: r1((a7 / y - 1) * 100), h: `${sgn(hm, 1)}% on its 2-year average`, hm,
    flag: Math.abs(hm) >= 8, s: ma7(m, 90, 1), d: addDays(g.first, n - 1) };
}

function orbitRow(r: Row, o: any): Row | null {
  const name = r.l.replace(/, heat detections$/, "");
  const reg = o?.t?.regions.find((x: any) => x.name === name);
  const l = reg && o.t.latest?.[reg.key];
  if (!l) return r;
  return { ...r, v: `${l.count.toLocaleString("en-US")} in 24 hours`, c: null, h: `${Math.round(l.frp).toLocaleString("en-US")} MW radiative power`,
    flag: false, d: o.t.fetched.slice(0, 10) };
}

const pct = (p: number) => (p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`);
const shape = (t: string) => t.replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, "M").replace(/\d+/g, "N");

function predictionsRow(r: Row, pr: any, today: string): Row | null {
  if (!pr) return r;
  const src = r.sub.split(",")[0];
  const live = (e: any) => !e.end || e.end.slice(0, 10) >= today;
  let e = pr.ev.find((x: any) => x.u === r.u && x.t === r.l && live(x));
  if (!e) {
    // the series' next market: same source, same title once dates and numbers are set aside
    const cands = pr.ev.filter((x: any) => x.v === src && shape(x.t) === shape(r.l) && live(x)).sort((a: any, b: any) => (a.end ?? "").localeCompare(b.end ?? ""));
    e = cands[0];
  }
  if (!e || !e.o?.length) return null;
  const top = [...e.o].sort((a: any, b: any) => b[1] - a[1])[0];
  const c = r1((top[1] - top[2]) * 100);
  return { ...r, l: e.t, sub: `${src}, leading outcome: ${top[0]}`, v: pct(top[1]), c, h: `$${Math.round(e.v24 / 1000).toLocaleString("en-US")}k traded in 24 hours`,
    flag: Math.abs(c) >= 5, u: e.u, d: pr.fetched?.[src]?.slice(0, 10) ?? today };
}

// ---- companies strip ----

function companies(co: Row[], ins: any, pos: any, at: any, today: string): Row[] {
  const from = addDays(today, -45);
  return co.map((c) => {
    const tr = (ins?.trades ?? []).filter((t: any) => t.t === c.t && t.d >= from && (t.k === "P" || t.k === "S"));
    const net = tr.reduce((s: number, t: any) => s + (t.k === "P" ? t.v : -t.v), 0);
    const sh = pos?.sh?.[c.t];
    const art = at?.arts.find((x: any) => x.k === c.t);
    const rd = art ? r2(art.v[art.v.length - 1] / median(art.v.slice(-61, -1))) : c.rd;
    const gov = (ins?.acts ?? []).filter((a: any) => a.t === c.t && a.d >= from).reduce((s: number, a: any) => s + a.v, 0);
    return { ...c, net, nt: tr.length, sr: sh?.r ? sh.r[sh.r.length - 1] : null, sa: sh?.r ? sh.a : null, rd, gov: gov || null };
  });
}

// ---- the whole file ----

export function buildCx(template: any, extra: { mk?: (sub: any) => any; notes?: (sub: any) => any } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const src = { ships: j("ships"), attention: j("attention"), positioning: j("positioning"), power: j("power"), orbit: j("orbit"), predictions: j("predictions"), insiders: j("insiders") };
  const out = structuredClone(template);
  out.asof = today;
  for (const sub of Object.values<any>(out.subjects)) {
    for (const g of sub.groups) {
      g.rows = g.rows
        .map((r: Row) => {
          switch (g.to) {
            case "ships": return shipsRow(r, src.ships);
            case "attention": return attentionRow(r, src.attention);
            case "positioning": return positioningRow(r, src.positioning);
            case "power": return powerRow(r, src.power);
            case "orbit": return orbitRow(r, src.orbit);
            case "predictions": return predictionsRow(r, src.predictions, today);
            default: return r;
          }
        })
        .filter((r: Row | null, i: number, all: (Row | null)[]) => r && all.findIndex((x) => x && x.l === r.l && x.u === r.u) === i);
    }
    sub.groups = sub.groups.filter((g: any) => g.rows.length);
    if (sub.co) sub.co = companies(sub.co, src.insiders, src.positioning, src.attention, today);
    if (extra.mk) sub.mk = extra.mk(sub) ?? sub.mk;
    if (extra.notes && sub.res) sub.res.notes = extra.notes(sub) ?? sub.res.notes;
  }
  return out;
}

export const cxJs = (cx: any) => `window.FERAL_CX=${JSON.stringify(cx)};\n`;
