// dashboards/index.html: each dashboard's tile (its headline figure, a line about it, a small chart and its source),
// drawn from the parts the dashboard builders just made (collector/data/pages/), so nothing is fetched twice.
// Watchlist breadth keeps its tile: its dashboard is not rebuilt (it counts the written close notes).

import type { PageBuilder } from "../pages";
import { savedParts } from "../pages";
import type { Part } from "../patch";
import { dayName, iso, MINUS, monthName, T } from "../crypto/format";

const f1 = (v: number) => v.toFixed(1);
const signed = (v: number, dp: number, unit = "") => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(dp)}${unit}`;
};
const mv = (v: number, dp: number, unit = "%") => {
  const r = Number(v.toFixed(dp));
  return r === 0 ? `${Math.abs(r).toFixed(dp)}${unit}` : `<span class="mv mv--${r > 0 ? "up" : "down"}">${signed(v, dp, unit)}</span>`;
};
const esc = (s: string) => s.replace(/&(?!amp;)/g, "&amp;");
const attr = (s: string) => esc(s).replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
const short = (d: string) => dayName(d).replace(/ \d{4}$/, "");
const monthBack = (d: string, n: number) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};
const hex = (c: number[]) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * Math.max(0, Math.min(1, t)));
const RED = [0xb3, 0x21, 0x2a], GREEN = [0x0f, 0x7a, 0x3a];
/** Fill for a day's move: darker for small moves, full colour at the largest. */
const heat = (v: number, max: number) => {
  const t = Math.sqrt(Math.abs(v) / (max || 1));
  return v >= 0 ? hex(mix([0x0e, 0x4a, 0x2b], GREEN, t)) : hex(mix([0x5a, 0x17, 0x1c], RED, t));
};
/** Fill for a correlation: grey at zero. */
const corrFill = (r: number) => hex(mix([0x30, 0x2f, 0x34], r >= 0 ? GREEN : RED, Math.abs(r)));

/** The data and the source line a dashboard builder saved. */
function dash(slug: string) {
  const p = savedParts(`dashboards/${slug}`);
  if (!p) throw new Error(`dashboards/${slug} has not been built`);
  const html = p.parts.map((x: Part) => x.html).join("");
  const json = html.match(/id="dd-data">([\s\S]*?)<\/script>/)![1];
  const src = html.match(/<p class="report__src">([\s\S]*?)\.?<\/p>/)![1];
  return { d: JSON.parse(json), src };
}

const svg = (h: number, label: string, body: string) => `<svg class="chart chart--tile" viewBox="0 0 320 ${h}" role="img" aria-label="${attr(label)}">${body}</svg>`;

/** Ranked bars about a centre line (global indices, FX majors). */
function bars(items: [string, number][], step: number) {
  const max = Math.max(...items.map(([, v]) => Math.abs(v))) || 1, h = items.length * step;
  let b = `<line class="ref" x1="206" x2="206" y1="0" y2="${f1(h)}"/>`;
  items.forEach(([n, v], i) => {
    const w = Math.max(1, (Math.abs(v) / max) * 66), y0 = i * step + (step - 10) / 2 - 1, yt = i * step + step / 2 + 4;
    const cls = v >= 0 ? "up" : "down";
    b += `<g><title>${esc(n)}: ${signed(v, 2, "%")}</title><text class="chart__label" x="0.0" y="${f1(yt)}">${esc(n)}</text><rect class="${cls}" x="${f1(v >= 0 ? 206 : 206 - w)}" y="${f1(y0)}" width="${f1(w)}" height="10"/><text class="chart__value mv--${cls}" x="320.0" y="${f1(yt)}" text-anchor="end">${signed(v, 2, "%")}</text></g>`;
  });
  return { h, b };
}

/** Lines over the same scale with their last values labelled on the right. */
function lines(series: { cls: string; label: string; v: number[] }[], ref?: number) {
  const all = series.flatMap((s) => s.v).concat(ref ?? []);
  const lo = Math.min(...all), hi = Math.max(...all), y = (v: number) => 166 - ((v - lo) / (hi - lo || 1)) * 156;
  let b = [10, 88, 166].map((g) => `<line class="grid-line" x1="0" x2="238" y1="${g}" y2="${g}"/>`).join("");
  if (ref != null) b += `<line class="ref" x1="0" x2="238" y1="${f1(y(ref))}" y2="${f1(y(ref))}"/>`;
  const ends = series.map((s) => y(s.v.at(-1)!));
  // Labels at least 14 apart.
  const ly = ends.slice();
  if (ly.length === 2 && Math.abs(ly[0] - ly[1]) < 14) {
    const m = (ly[0] + ly[1]) / 2, up = ly[0] <= ly[1] ? 0 : 1;
    ly[up] = m - 7;
    ly[1 - up] = m + 7;
  }
  series.forEach((s, i) => {
    const step = 238 / (s.v.length - 1);
    b += `<path class="${s.cls}" d="${s.v.map((v, k) => `${k ? "L" : "M"}${f1(k * step)} ${f1(y(v))}`).join(" ")}"/>`;
    if (i === 0) b += `<circle class="dot" cx="238.0" cy="${f1(ends[0])}" r="2.6"/>`;
  });
  series.forEach((s, i) => (b += `<text class="chart__value" x="248.0" y="${f1(ly[i] + 4)}">${s.label}</text>`));
  return b;
}

interface Tile { read: string; chart: string; src: string }

function sectorTile(): Tile {
  const { d, src } = dash("sector-heatmap");
  const names: string[] = d.names, v: number[] = d.ranges["1D"].values;
  const items = names.map((n, i) => [n, v[i]] as [string, number]).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...items.map(([, x]) => Math.abs(x)));
  const SHORT: Record<string, string> = { "Cons. staples": "Staples", Communications: "Comms", "Cons. discretionary": "Cons. disc." };
  const w = 77.8, h = 56.7;
  const cells = items.map(([n, x], i) => {
    const cx = (i % 4) * 80.75, cy = Math.floor(i / 4) * 59.65;
    return `<g><title>${esc(n)}: ${signed(x, 2, "%")}</title><rect x="${f1(cx)}" y="${f1(cy)}" width="${w}" height="${h}" style="fill:${heat(x, max)}"/><text class="chart__heat" x="${f1(cx + 9)}" y="${f1(cy + 24.3)}">${esc(SHORT[n] ?? n)}</text><text class="chart__heat chart__heat--v" x="${f1(cx + 9)}" y="${f1(cy + 41.3)}">${signed(x, 2, "%")}</text></g>`;
  });
  return { read: rankedRead(items, "sectors"), chart: svg(176, `S&P 500 sector ETFs ranked by the day's move: ${items.map(([n, x]) => `${n} ${signed(x, 2, "%")}`).join(", ")}`, cells.join("")), src: `Equities. ${src}` };
}

/** "Technology −3.76%. Weakest of 11 sectors. 5 of 11 rose; Health care +1.57% led." */
function rankedRead(items: [string, number][], what: string) {
  const best = items[0], worst = items.at(-1)!, rose = items.filter(([, x]) => x > 0).length, n = items.length;
  const big = Math.abs(worst[1]) > Math.abs(best[1]) ? worst : best;
  const sub = big === worst ? `Weakest of ${n} ${what}. ${rose} of ${n} rose; ${esc(best[0])} ${mv(best[1], 2)} led.` : `Strongest of ${n} ${what}. ${rose} of ${n} rose; ${esc(worst[0])} ${mv(worst[1], 2)} lagged.`;
  return `<p class="dash-tile__fig">${esc(big[0])} ${mv(big[1], 2)}</p><p class="dash-tile__sub">${sub}</p>`;
}

function indicesTile(): Tile {
  const { d, src } = dash("global-indices");
  const items = (d.names as string[]).map((n, i) => [n, d.ranges["1D"].values[i]] as [string, number]).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
  const { h, b } = bars(items, 22);
  return { read: rankedRead(items, "benchmarks"), chart: svg(h, `Equity index moves at each latest local close: ${items.map(([n, x]) => `${n} ${signed(x, 2, "%")}`).join(", ")}`, b), src: `Equities. ${src}` };
}

function fxTile(): Tile {
  const { d, src } = dash("fx-majors");
  const items = (d.names as string[]).map((n, i) => [n, d.ranges["1D"].values[i]] as [string, number]).filter(([, x]) => x != null).sort((a, b) => b[1] - a[1]);
  const { h, b } = bars(items, 24);
  const big = items.reduce((a, c) => (Math.abs(c[1]) > Math.abs(a[1]) ? c : a));
  const up = items.filter(([, x]) => x > 0).length, down = items.filter(([, x]) => x < 0).length;
  const read = `<p class="dash-tile__fig">Dollar ${mv(big[1], 2)}</p><p class="dash-tile__sub">against the ${esc(big[0].replace(/^[A-Z]/, (c) => c.toLowerCase()).replace(/^(swiss|canadian|australian|japanese|new zealand|swedish|norwegian|chinese|mexican|indian|brazilian|korean|south african)/i, (m) => m[0].toUpperCase() + m.slice(1)))}, its largest move. Stronger against ${up} of ${items.length} majors, weaker against ${down}.</p>`;
  return { read, chart: svg(h, `The US dollar's move against each major currency: ${items.map(([n, x]) => `${n} ${signed(x, 2, "%")}`).join(", ")}`, b), src: `Cross-asset. ${src}` };
}

function volTile(): Tile {
  const { d, src } = dash("volatility-term-structure");
  const now: number[] = d.values, cmp = d.compare["1W"], then: number[] = cmp.values;
  const all = [...now, ...then].filter((x) => x != null), mn = Math.min(...all), mx = Math.max(...all), pad = (mx - mn) * 0.15 || 1;
  const y = (v: number) => 140 - ((v - (mn - pad)) / (mx - mn + 2 * pad)) * 114;
  const xs = [24, 104, 184, 264], LBL = ["9 days", "1 month", "3 months", "6 months"];
  let b = [26, 83, 140].map((g) => `<line class="grid-line" x1="0" x2="320" y1="${g}" y2="${g}"/>`).join("");
  b += `<path class="dash" d="${then.map((v, i) => `${i ? "L" : "M"}${f1(xs[i])} ${f1(y(v))}`).join(" ")}"/>`;
  b += `<path class="line" d="${now.map((v, i) => `${i ? "L" : "M"}${f1(xs[i])} ${f1(y(v))}`).join(" ")}"/>`;
  now.forEach((v, i) => {
    b += `<g><title>${d.labels[i]}: ${v.toFixed(2)} (${short(cmp.date)}: ${then[i].toFixed(2)})</title><circle class="dot" cx="${f1(xs[i])}" cy="${f1(y(v))}" r="3"/></g><text class="chart__value" x="${f1(xs[i])}" y="${f1(y(v) - 10)}" text-anchor="middle">${v.toFixed(2)}</text><text class="chart__label" x="${f1(xs[i])}" y="170.0" text-anchor="middle">${LBL[i]}</text>`;
  });
  b += `<text class="chart__label" x="272.0" y="${f1(y(then[3]) + 4)}">${short(cmp.date)}</text>`;
  const shape = now[0] > now[1] ? "The 9-day sits above the 1-month: the front of the curve is inverted." : now[1] > now[2] ? "The 1-month sits above the 3-month: the curve is inverted." : "The curve rises with the horizon, as usual in calm markets.";
  const read = `<p class="dash-tile__fig">VIX ${now[1].toFixed(2)}</p><p class="dash-tile__sub">${mv(now[1] - then[1], 2, "")} points since ${short(cmp.date)}. ${shape}</p>`;
  return { read, chart: svg(176, `Cboe S&P 500 implied volatility by expiry on ${short(d.date)} against ${short(cmp.date)}: ${now.map((v, i) => `${d.labels[i]} ${v.toFixed(2)}`).join(", ")}`, b), src: `Cross-asset. ${src}` };
}

function commoditiesTile(): Tile {
  const { d, src } = dash("commodities");
  const dates: string[] = d.dates, n = Math.min(90, dates.length);
  const get = (name: string) => d.series.find((s: { name: string }) => s.name === name).values as (number | null)[];
  const fill = (v: (number | null)[]) => { let l = v.find((x) => x != null) ?? 0; return v.map((x) => (x == null ? l : (l = x))); };
  const wti = fill(get("WTI crude")), gold = fill(get("Gold"));
  const w = wti.slice(-n), g = gold.slice(-n);
  const rw = w.map((x) => (x / w[0]) * 100), rg = g.map((x) => (x / g[0]) * 100);
  const start = dates.at(-n)!, end = dates.at(-1)!;
  const dw = (wti.at(-1)! / wti.at(-2)! - 1) * 100, dg = (gold.at(-1)! / gold.at(-2)! - 1) * 100;
  const b = lines([{ cls: "line", label: `WTI ${rw.at(-1)!.toFixed(1)}`, v: rw }, { cls: "dash", label: `Gold ${rg.at(-1)!.toFixed(1)}`, v: rg }], 100);
  const read = `<p class="dash-tile__fig">WTI ${mv(dw, 2)}</p><p class="dash-tile__sub">on the day; Gold ${mv(dg, 2)}. Since ${short(start)}: WTI ${Math.round(rw.at(-1)!)}, gold ${Math.round(rg.at(-1)!)} (start = 100).</p>`;
  return { read, chart: svg(176, `WTI crude and gold front-month futures, rebased to 100 on ${short(start)}: WTI ${rw.at(-1)!.toFixed(1)}, gold ${rg.at(-1)!.toFixed(1)} on ${short(end)}`, b), src: `Cross-asset. ${src}` };
}

function creditTile(): Tile {
  const { d, src } = dash("credit-spreads");
  const dates: string[] = d.dates, n = Math.min(120, dates.length);
  const get = (name: string) => d.series.find((s: { name: string }) => s.name === name).values as (number | null)[];
  const fill = (v: (number | null)[]) => { let l = v.find((x) => x != null) ?? 0; return v.map((x) => (x == null ? l : (l = x))); };
  const hyAll = fill(get("High yield")), ig = fill(get("Investment grade")).slice(-n), hy = hyAll.slice(-n);
  const end = dates.at(-1)!, mAgo = dates.filter((x) => x <= monthBack(end, 1)).at(-1)!;
  const chg = (hyAll.at(-1)! - hyAll[dates.indexOf(mAgo)]) * 100;
  const b = lines([{ cls: "line", label: `HY ${hy.at(-1)!.toFixed(2)}%`, v: hy }, { cls: "dash", label: `IG ${ig.at(-1)!.toFixed(2)}%`, v: ig }]);
  const read = `<p class="dash-tile__fig">High yield ${hy.at(-1)!.toFixed(2)}%</p><p class="dash-tile__sub">${mv(chg, 0, "bp")} in a month. Investment grade ${ig.at(-1)!.toFixed(2)}%.</p>`;
  return { read, chart: svg(176, `Option-adjusted spreads over Treasuries since ${short(dates.at(-n)!)}: high yield ${hy.at(-1)!.toFixed(2)}%, investment grade ${ig.at(-1)!.toFixed(2)}% on ${short(end)}`, b), src: `Rates and credit. ${src}` };
}

function inflationTile(): Tile {
  const { d, src } = dash("inflation-and-labour");
  const dates: string[] = d.dates.slice(-48), cpi: (number | null)[] = d.cpi.slice(-48), jobs: (number | null)[] = d.jobs.slice(-48);
  const step = 250 / (dates.length - 1);
  const cv = cpi.filter((x): x is number => x != null), cmin = Math.min(...cv), cmax = Math.max(...cv);
  const cy = (v: number) => 110 - ((v - cmin) / (cmax - cmin || 1)) * 100;
  let path = "", lastI = 0;
  cpi.forEach((v, i) => { if (v != null) { path += `${path ? " L" : "M"}${f1(i * step)} ${f1(cy(v))}`; lastI = i; } });
  const jv = jobs.filter((x): x is number => x != null), jpos = Math.max(0, ...jv), jneg = Math.max(0, ...jv.map((x) => -x));
  const zero = 172 - (52 * jneg) / (jpos + jneg || 1), k = 52 / (jpos + jneg || 1);
  let b = `<path class="line" d="${path}"/><circle class="dot" cx="${f1(lastI * step)}" cy="${f1(cy(cpi[lastI]!))}" r="2.6"/><text class="chart__value" x="${f1(lastI * step + 10)}" y="${f1(cy(cpi[lastI]!) + 4)}">CPI ${cpi[lastI]!.toFixed(1)}%</text>`;
  jobs.forEach((v, i) => {
    if (v == null) return;
    const h = Math.abs(v) * k;
    b += `<rect class="${v >= 0 ? "up" : "down"}" x="${f1(i * step + 0.8)}" y="${f1(v >= 0 ? zero - h : zero)}" width="3.6" height="${f1(Math.max(h, 0.5))}"><title>${monthName(dates[i])}: ${signed(v, 0, "k")} jobs</title></rect>`;
  });
  const jl = jobs.map((x, i) => [x, i] as const).filter(([x]) => x != null).at(-1)!;
  const read = `<p class="dash-tile__fig">CPI ${cpi[lastI]!.toFixed(1)}%</p><p class="dash-tile__sub">year on year in ${monthName(dates[lastI])}. Payrolls ${mv(jl[0]!, 0, "k")} in ${monthName(dates[jl[1]])}.</p>`;
  return { read, chart: svg(176, `US consumer price inflation, year on year, ${cpi[lastI]!.toFixed(1)}% in ${monthName(dates[lastI])}, above monthly payroll changes, ${signed(jl[0]!, 0)} thousand in ${monthName(dates[jl[1]])}`, b), src: `Macro and the Fed. ${src}` };
}

function correlationTile(): Tile {
  const { d, src } = dash("cross-asset-correlation");
  const names: string[] = d.names, sh: string[] = d.short, w = d.windows["3M"], m: number[][] = w.matrix;
  const end = src.match(/(\d+ \w{3}) \d{4}$/)?.[1] ?? "";
  let b = "";
  for (let c = 0; c < 4; c++) b += `<text class="chart__label" x="${f1(44 + c * 69.75 + 33.4)}" y="13.0" text-anchor="middle">${esc(sh[c])}</text>`;
  const pairs: string[] = [];
  for (let r = 1; r < 5; r++) {
    const y = 20 + (r - 1) * 39.73;
    b += `<text class="chart__label" x="0.0" y="${f1(y + 22.4)}">${esc(sh[r])}</text>`;
    for (let c = 0; c < r; c++) {
      const x = 44 + c * 69.75, v = m[r][c];
      b += `<g><title>${esc(names[r])} and ${esc(names[c])}: ${signed(v, 2)}</title><rect x="${f1(x)}" y="${f1(y)}" width="66.8" height="36.8" style="fill:${corrFill(v)}"/><text class="chart__heat" x="${f1(x + 33.4)}" y="${f1(y + 22.4)}" text-anchor="middle">${signed(v, 2)}</text></g>`;
    }
  }
  for (let r = 0; r < 5; r++) for (let c = r + 1; c < 5; c++) pairs.push(`${names[r]} and ${names[c]} ${signed(m[r][c], 2)}`);
  const v = m[0][1], how = Math.abs(v) < 0.2 ? "barely move together" : v > 0 ? "tend to move together" : "tend to move in opposite directions";
  const read = `<p class="dash-tile__fig">${esc(sh[0])} and ${esc(sh[1])} ${signed(v, 2)}</p><p class="dash-tile__sub">Stocks and long Treasuries ${how} over ${w.sessions} sessions.</p>`;
  return { read, chart: svg(176, `Correlation of daily returns over ${w.sessions} sessions to ${end}: ${pairs.join(", ")}`, b), src: `Cross-asset. ${src}` };
}

const TILES: [string, () => Tile][] = [
  ["sector-heatmap", sectorTile], ["volatility-term-structure", volTile], ["global-indices", indicesTile], ["fx-majors", fxTile],
  ["commodities", commoditiesTile], ["credit-spreads", creditTile], ["inflation-and-labour", inflationTile], ["cross-asset-correlation", correlationTile],
];

export const dashboardsIndex: PageBuilder = {
  key: "dashboards",
  everyMs: 2 * 3600_000,
  async build() {
    const t = Date.now();
    const parts: Part[] = [];
    let latest = "";
    for (const [slug, make] of TILES) {
      let tile: Tile;
      try {
        tile = make();
      } catch (e) {
        console.warn(`dashboards tile ${slug}: ${(e as Error).message}`);
        continue;
      }
      const day = tile.src.match(/(\d+ \w{3} \d{4})$/)?.[1];
      if (day && /^\d/.test(day)) {
        const i = iso(Date.parse(`${day} UTC`));
        if (i > latest) latest = i;
      }
      parts.push({
        from: `<a href="${slug}/" class="dash-tile__link">`,
        to: "</a>",
        html: `<a href="${slug}/" class="dash-tile__link"><div class="dash-tile__top">${TOP[slug]}</div><div class="dash-tile__read">${tile.read}</div><div class="dash-tile__chart draw">${tile.chart}</div><p class="dash-tile__src">${tile.src}</p></a>`,
      });
    }
    if (!parts.length) throw new Error("no dashboard data yet");
    if (latest) {
      const wd = new Date(T(latest)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
      parts.unshift({ from: '<p class="page__asof">Figures to the close of ', to: "</p>", html: `<p class="page__asof">Figures to the close of ${wd} ${dayName(latest)}. Each tile names its own source and date.</p>` });
    }
    return { t, parts };
  },
};

const TOP: Record<string, string> = Object.fromEntries(
  [
    ["sector-heatmap", "Sector heatmap"], ["volatility-term-structure", "Volatility term structure"], ["global-indices", "Global indices"], ["fx-majors", "FX majors"],
    ["commodities", "Commodities"], ["credit-spreads", "Credit spreads"], ["inflation-and-labour", "Inflation and labour"], ["cross-asset-correlation", "Cross-asset correlation"],
  ].map(([s, n]) => [s, `<h3 aria-level="2">${n}</h3><span class="dash-tile__go"><svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></span>`]),
);
