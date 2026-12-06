// world/: fifty markets on eight measures. Index returns, volatility and currencies from Yahoo Finance;
// the slow figures (bond yields, GDP, inflation, unemployment) as collector/world/meta.json holds them,
// refreshed from the OECD and the World Bank at each deploy by collector/world/slow.ts.

import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { yahooDaily } from "../yahoo";
import META from "./meta.json";

interface Fig { v: number; when: string; src: string }
interface Axis { k: string; label: string; short: string; unit: string; move: boolean }
const AXES = META.axes as Axis[];
const SLOW = META.slow as Record<string, Record<string, Fig>>;
/** Each market's last good Yahoo figures, for a market Yahoo has nothing on (the Merval stopped updating there in October 2026). */
const LAST = META.last as unknown as Record<string, Record<string, Fig> & { d1: number | null }>;

const r2 = (v: number) => Number(v.toFixed(2));
const monthBack = (d: string, n: number) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};
const plain = (v: number, dp: number) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp }).replace("-", MINUS);
const signed = (v: number, dp: number) => {
  const r = Number(v.toFixed(dp));
  return (r > 0 ? "+" : r < 0 ? MINUS : "") + plain(Math.abs(r), dp);
};
const shown = (a: Axis, f: Fig | undefined, html: boolean) => {
  if (!f) return html ? '<span class="wm-na">No figure</span>' : "no figure";
  const s = (a.move ? signed(f.v, 2) : plain(f.v, 2)) + a.unit;
  if (!html || !a.move) return s;
  const c = s[0] === "+" ? "mv mv--up" : s[0] === MINUS ? "mv mv--down" : "";
  return c ? `<span class="${c}">${s}</span>` : s;
};
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** The closes that are final: in the evening (ET) today's, otherwise up to yesterday's. */
function cutoff() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  return Number(p.hour) >= 17 ? today : iso(T(today) - DAY);
}

function measures(s: Map<string, number>, upTo: string) {
  const ks = [...s.keys()].filter((d) => d <= upTo && Number.isFinite(s.get(d))).sort();
  if (ks.length < 30) return null;
  const last = ks.at(-1)!, v = s.get(last)!;
  const at = (d: string) => s.get(ks.filter((x) => x <= d).at(-1)!)!;
  const from3 = ks.filter((x) => x <= monthBack(last, 3)).at(-1)!;
  const w = ks.filter((d) => d >= from3);
  const r = w.slice(1).map((d, i) => Math.log(s.get(d)! / s.get(w[i])!));
  const mu = r.reduce((a, b) => a + b, 0) / r.length;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - mu) ** 2, 0) / (r.length - 1)) * Math.sqrt(252) * 100;
  return {
    last,
    d1: (v / s.get(ks.at(-2)!)! - 1) * 100,
    m1: (v / at(monthBack(last, 1)) - 1) * 100,
    ytd: (v / at(`${Number(last.slice(0, 4)) - 1}-12-31`) - 1) * 100,
    vol: sd,
  };
}

/** The radar for one market, as the page draws it: each spoke from the lowest figure (near the centre) to the highest. */
function mini(isoC: string, figs: Record<string, Fig>, scale: Record<string, { lo: number; hi: number }>, on: boolean, name: string, index: string) {
  const n = AXES.length, R = 46, ang = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const pt = (i: number, rad: number) => [60 + rad * Math.cos(ang(i)), 60 + rad * Math.sin(ang(i))].map((x) => x.toFixed(1));
  const pos = AXES.map((a, i) => {
    const f = figs[a.k];
    if (!f) return null;
    const sc = scale[a.k];
    const frac = sc.hi === sc.lo ? 0.5 : (f.v - sc.lo) / (sc.hi - sc.lo);
    return pt(i, R * (0.12 + 0.88 * frac));
  });
  let svg = [0.25, 0.5, 0.75, 1].map((k) => `<circle class="grid-line wm-ring" cx="60" cy="60" r="${(R * k).toFixed(1)}"/>`).join("");
  svg += AXES.map((_, i) => { const [x, y] = pt(i, R); return `<line class="grid-line" x1="60" y1="60" x2="${x}" y2="${y}"/>`; }).join("");
  svg += pos.map((p, i) => { const q = pos[(i + 1) % n]; return p && q ? `<line class="wm-edge" x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>` : ""; }).join("");
  svg += pos.map((p, i) => (p ? `<circle class="dot" cx="${p[0]}" cy="${p[1]}" r="2.2"><title>${AXES[i].short}: ${shown(AXES[i], figs[AXES[i].k], false)}, ${figs[AXES[i].k].when}</title></circle>` : "")).join("");
  return `<li><button type="button" class="wm-mini" data-m="${isoC}" aria-pressed="${on}"><svg class="chart wm-mini__svg" viewBox="0 0 120 120" aria-hidden="true">${svg}</svg><span class="wm-mini__name">${esc(name)}</span><span class="wm-mini__idx">${esc(index)}</span><span class="wm-mini__read" aria-hidden="true"></span></button></li>`;
}

export const worldPage: PageBuilder = {
  key: "world",
  everyMs: 2 * 3600_000,
  async build() {
    const t = Date.now();
    const upTo = cutoff();
    const from = Math.floor(T(`${Number(upTo.slice(0, 4)) - 1}-11-01`) / 1000);
    const fxCache = new Map<string, Map<string, number>>();
    const figures: Record<string, Record<string, Fig>> = {};
    let maxLast = "";
    const globe: { iso: string; name: string; index: string; lon: number; lat: number; d1: number | null; m1: number | null; ytd: number | null }[] = [];
    for (const m of META.markets as { iso: string; name: string; index: string; lon: number; lat: number; sym: string; cur?: string }[]) {
      const f: Record<string, Fig> = {};
      let mm: ReturnType<typeof measures> = null;
      try {
        mm = measures(await yahooDaily(m.sym, from), upTo);
      } catch (e) {
        console.error("world", m.sym, String(e));
      }
      if (mm) {
        if (mm.last > maxLast) maxLast = mm.last;
        const when = dayName(mm.last);
        f.ret1m = { v: r2(mm.m1), when, src: "Yahoo Finance" };
        f.ytd = { v: r2(mm.ytd), when, src: "Yahoo Finance" };
        f.vol3m = { v: r2(mm.vol), when, src: "Yahoo Finance" };
      } else for (const k of ["ret1m", "ytd", "vol3m"]) if (LAST[m.iso][k]) f[k] = LAST[m.iso][k];
      if (m.cur) {
        try {
          if (!fxCache.has(m.cur)) fxCache.set(m.cur, await yahooDaily(`USD${m.cur}=X`, from));
          const s = fxCache.get(m.cur)!;
          const ks = [...s.keys()].filter((d) => d <= upTo && new Date(T(d)).getUTCDay() % 6 !== 0).sort();
          const last = ks.at(-1)!;
          const base = s.get(ks.filter((x) => x <= `${Number(last.slice(0, 4)) - 1}-12-31`).at(-1)!)!;
          f.fx = { v: r2((base / s.get(last)! - 1) * 100), when: dayName(last), src: "Yahoo Finance" };
        } catch (e) {
          console.error("world fx", m.cur, String(e));
          if (LAST[m.iso].fx) f.fx = LAST[m.iso].fx;
        }
      }
      Object.assign(f, SLOW[m.iso]);
      figures[m.iso] = Object.fromEntries(AXES.filter((a) => f[a.k]).map((a) => [a.k, f[a.k]]));
      globe.push({ iso: m.iso, name: m.name, index: m.index, lon: m.lon, lat: m.lat, d1: mm ? r2(mm.d1) : LAST[m.iso].d1, m1: f.ret1m?.v ?? null, ytd: f.ytd?.v ?? null });
    }
    const markets = META.markets as { iso: string; name: string; index: string }[];
    const scale: Record<string, { lo: number; hi: number; lo_m: string; hi_m: string }> = {};
    for (const a of AXES) {
      let lo: [number, string] | null = null, hi: [number, string] | null = null;
      for (const m of markets) {
        const f = figures[m.iso][a.k];
        if (!f) continue;
        if (!lo || f.v < lo[0]) lo = [f.v, m.iso];
        if (!hi || f.v > hi[0]) hi = [f.v, m.iso];
      }
      if (lo && hi) scale[a.k] = { lo: lo[0], hi: hi[0], lo_m: lo[1], hi_m: hi[1] };
    }
    const { links, ...rest } = META.globe as Record<string, unknown>;
    const wg = { markets: globe, links, asof: maxLast, ...rest };
    const wm = { axes: AXES, markets: markets.map(({ iso: i, name, index }) => ({ iso: i, name, index })), figures, scale, start: META.start };
    const name = (i: string) => markets.find((m) => m.iso === i)!.name;
    const sideRows = AXES.filter((a) => scale[a.k]).map((a) => {
      const s = scale[a.k];
      const lv = (v: number) => shown(a, { v, when: "", src: "" }, true);
      return `<li class="kpi__item"><span class="kpi__name">${a.short}</span><span class="kpi__level">${lv(s.lo)} to ${lv(s.hi)}</span><span class="kpi__chg">${esc(name(s.lo_m))} to ${esc(name(s.hi_m))}</span></li>`;
    }).join("");
    const minis = markets.map((m) => mini(m.iso, figures[m.iso], scale, (META.start as string[]).includes(m.iso), m.name, m.index)).join("");
    const head = `<thead><tr><th scope="col">Market</th>${AXES.map((a) => `<th scope="col" class="num">${a.short}</th>`).join("")}</tr></thead>`;
    const body = markets.map((m) => `<tr><th scope="row">${esc(m.name)}<span>${esc(m.index)}</span></th>${AXES.map((a) => `<td class="num">${shown(a, figures[m.iso][a.k], true)}</td>`).join("")}</tr>`).join("");
    const et = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const stamp = `${et.day} ${et.month} ${et.year}, ${et.hour}:${et.minute} ${String(et.dayPeriod).toLowerCase()} ET`;
    const parts: Part[] = [
      { from: '<p class="note__meta">Yahoo Finance, OECD, World Bank, IMF. Updated ', to: "</p>", html: `<p class="note__meta">Yahoo Finance, OECD, World Bank, IMF. Updated ${stamp}.</p>` },
      { from: '<script type="application/json" id="wg-data">', to: "</script>", html: `<script type="application/json" id="wg-data">${asJsonScript(wg)}</script>` },
      { from: '<script type="application/json" id="wm-data">', to: "</script>", html: `<script type="application/json" id="wm-data">${asJsonScript(wm)}</script>` },
      { from: '<ul class="kpi wm-scale">', to: "</ul>", html: `<ul class="kpi wm-scale">${sideRows}</ul>` },
      { from: '<ul class="wm-minis">', to: "</ul></section>", html: `<ul class="wm-minis">${minis}</ul></section>` },
      { from: '<caption class="visually-hidden">Eight measures for 50 markets</caption>', to: "</table>", html: `<caption class="visually-hidden">Eight measures for 50 markets</caption>\n          ${head}<tbody>${body}</tbody></table>` },
    ];
    return { t, parts };
  },
};
