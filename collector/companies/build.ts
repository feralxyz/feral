// Rebuilds the price-linked parts of the 2,094 company pages (companies/<slug>/index.html) from Yahoo Finance
// daily closes. Run once a day before the site is built (.github/workflows/deploy.yml), like the coin pages:
//   bun collector/companies/build.ts            every company
//   bun collector/companies/build.ts aapl 0001-hk   some
//   bun collector/companies/build.ts --base     (once) record the baseline in collector/companies/base.json
//
// What changes: the quote, market value, P/E, price to book, dividend yield, 52-week range, the price
// chart, returns against the sector and the benchmark, risk, and each peer's P/E and yield.
// Figures from the reports (revenue, margins, cash flow, EPS, dividends a share) stay as the pages were
// built: they need Yahoo's signed-in endpoints. Market value, P/E, price to book and yield move with the
// price from the baseline (the pages as copied, closes of 4 Dec 2026), so they do not drift day by day.
// A company whose prices cannot be fetched keeps its page as it was.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, dayName, iso, MINUS, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { yahooChart } from "../yahoo";

const ROOT = join(import.meta.dir, "..", "..", "companies");
const BASE_FILE = join(import.meta.dir, "base.json");
const DATA = /(<script type="application\/json" id="co-data">)([\s\S]*?)(<\/script>)/;
const BENCH: Record<string, string> = {
  "S&P 500": "^GSPC", "STOXX Europe 600": "^STOXX", "Nikkei 225": "^N225", TAIEX: "^TWII", KOSPI: "^KS11", "Hang Seng": "^HSI", "CSI 300": "000300.SS", "Nifty 50": "^NSEI",
};
const CODE: Record<string, string> = {
  $: "USD", "CN¥": "CNY", "HK$": "HKD", "₩": "KRW", "NT$": "TWD", "¥": "JPY", "€": "EUR", "£": "GBP", "SEK ": "SEK", "₹": "INR", "CHF ": "CHF", "PLN ": "PLN", "NOK ": "NOK", "DKK ": "DKK",
};
const PENCE = new Set(["GBp", "GBX", "ZAc", "ILA"]);

interface Base { t: string; p0: number; mv0: number | null; pe0: number | null; dy0: number | null; pb0: number | null }
type Series = [string, number][];
interface Stats { last: string; px: number; prev: number; hist: Series; r1m: number | null; r3m: number | null; ytd: number | null; r1y: number | null; lo: number | null; hi: number | null }

const rnd = (v: number, dp: number) => Number(v.toFixed(dp));
const commas = (v: number, dp: number) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const signed = (v: number, dp: number, unit = "") => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(dp)}${unit}`;
};
const mv = (v: number | null, dp: number, unit = "%") => {
  if (v == null) return "n/a";
  const r = Number(v.toFixed(dp));
  return r === 0 ? `${Math.abs(r).toFixed(dp)}${unit}` : `<span class="mv mv--${r > 0 ? "up" : "down"}">${signed(v, dp, unit)}</span>`;
};
const big = (cur: string, v: number) => {
  const a = Math.abs(v), s = v < 0 ? MINUS : "";
  const n = a >= 1e12 ? `${(a / 1e12).toFixed(2)}tn` : a >= 1e9 ? `${(a / 1e9).toFixed(1)}bn` : `${(a / 1e6).toFixed(0)}m`;
  return `${s}${cur}${n}`;
};
/** "CN¥236.6bn" → 236.6e9 (null when there is no figure). */
const parseBig = (s: string) => {
  const m = s.replace(/<[^>]+>/g, "").match(/([−-]?)[^\d−-]*([\d,.]+)(tn|bn|m)\b/);
  if (!m) return null;
  return (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, "")) * { tn: 1e12, bn: 1e9, m: 1e6 }[m[3] as "tn" | "bn" | "m"];
};
const esc = (s: string) => s.replace(/&(?!amp;|lt;|gt;)/g, "&amp;");
const monthBack = (d: string, n: number) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};

/** The closes that are final: in the evening (New York) today's, otherwise up to yesterday's. */
function cutoff() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = `${p.year}-${p.month}-${p.day}`;
  return Number(p.hour) >= 17 ? today : iso(T(today) - DAY);
}

function kpis(html: string) {
  const out = new Map<string, { level: string; chg: string }>();
  for (const m of html.matchAll(/<li class="kpi__item"><span class="kpi__name">([^<]*)<\/span><span class="kpi__level">([\s\S]*?)<\/span><span class="kpi__chg">([\s\S]*?)<\/span><\/li>/g)) out.set(m[1], { level: m[2], chg: m[3] });
  return out;
}
function setKpi(html: string, name: string, level: string | null, chg: string | null) {
  const re = new RegExp(`(<li class="kpi__item"><span class="kpi__name">${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}</span><span class="kpi__level">)([\\s\\S]*?)(</span><span class="kpi__chg">)([\\s\\S]*?)(</span></li>)`);
  return html.replace(re, (_, a, l, b, c, e) => `${a}${level ?? l}${b}${chg ?? c}${e}`);
}

function stats(closes: Map<string, number>, upTo: string, scale: number): Stats | null {
  const s: Series = [...closes].filter(([d, v]) => d <= upTo && Number.isFinite(v) && v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => [d, v * scale]);
  if (s.length < 30) return null;
  const [last, px] = s.at(-1)!;
  const hist = s.filter(([d]) => d > monthBack(last, 12));
  const back = (n: number) => (s.length > n ? (px / s.at(-1 - n)![1] - 1) * 100 : null);
  const ye = s.filter(([d]) => d <= `${Number(last.slice(0, 4)) - 1}-12-31`).at(-1);
  return { last, px, prev: s.at(-2)![1], hist, r1m: back(21), r3m: back(63), ytd: ye ? (px / ye[1] - 1) * 100 : null, r1y: hist.length > 200 ? (px / hist[0][1] - 1) * 100 : null, lo: null, hi: null };
}
const logRets = (s: Series) => s.slice(1).map(([, v], i) => Math.log(v / s[i][1]));
const sd = (x: number[]) => {
  const m = x.reduce((a, b) => a + b, 0) / x.length;
  return Math.sqrt(x.reduce((a, b) => a + (b - m) ** 2, 0) / (x.length - 1));
};
const vol = (s: Series) => (s.length > 100 ? sd(logRets(s)) * Math.sqrt(252) * 100 : null);
function beta(a: Series, b: Series) {
  const bm = new Map(b), c = a.filter(([d]) => bm.has(d));
  if (c.length < 100) return null;
  const ra = c.slice(1).map(([, v], i) => v / c[i][1] - 1), rb = c.slice(1).map(([d], i) => bm.get(d)! / bm.get(c[i][0])! - 1);
  const ma = ra.reduce((x, y) => x + y, 0) / ra.length, mb = rb.reduce((x, y) => x + y, 0) / rb.length;
  let cov = 0, vb = 0;
  ra.forEach((x, i) => ((cov += (x - ma) * (rb[i] - mb)), (vb += (rb[i] - mb) ** 2)));
  return cov / vb;
}
function deepest(s: Series) {
  let hi = s[0], dd = 0, pk = "", tr = "";
  for (const p of s) {
    if (p[1] > hi[1]) hi = p;
    const f = p[1] / hi[1] - 1;
    if (f < dd) [dd, pk, tr] = [f, hi[0], p[0]];
  }
  return { dd: dd * 100, pk, tr };
}

// ---------------------------------------------------------------------------------------------- pages

const pageFile = (slug: string) => join(ROOT, slug, "index.html");
const slugs = () => readdirSync(ROOT).filter((s) => existsSync(pageFile(s)) && DATA.test(readFileSync(pageFile(s), "utf8")));
const readData = (html: string) => JSON.parse(html.match(DATA)![2]);

if (process.argv.includes("--base")) {
  const base: Record<string, Base> = {};
  for (const slug of slugs()) {
    const h = readFileSync(pageFile(slug), "utf8");
    const d = readData(h), k = kpis(h), self = d.peers.find((p: { t: string }) => p.t === d.t);
    const pb = k.get("Shareholders' equity")?.chg.match(/Price to book ([\d.]+)x/);
    base[slug] = { t: d.t, p0: d.price, mv0: parseBig(k.get("Market value")?.level ?? ""), pe0: /x$/.test(k.get("P/E, last 12 months")?.level ?? "") ? self?.pe ?? null : null, dy0: self?.dy ?? null, pb0: pb ? Number(pb[1]) : null };
  }
  writeFileSync(BASE_FILE, JSON.stringify(base) + "\n");
  console.log(`baseline of ${Object.keys(base).length} companies written`);
  process.exit(0);
}

const BASE: Record<string, Base> = JSON.parse(readFileSync(BASE_FILE, "utf8"));
const bySym = new Map(Object.entries(BASE).map(([slug, b]) => [b.t, slug]));
const want = process.argv.slice(2);
const all = slugs();
const upTo = cutoff();
const from = Math.floor(T(monthBack(upTo, 14)) / 1000);

// Every company's prices: the pages show peers and sector averages, so all are fetched even when some are asked for.
const st = new Map<string, Stats>();
const pages = new Map<string, { html: string; d: Record<string, any> }>();
for (const slug of all) {
  const html = readFileSync(pageFile(slug), "utf8");
  pages.set(slug, { html, d: readData(html) });
}
const need = want.length ? new Set(want.flatMap((s) => [s, ...(pages.get(s)?.d.peers ?? []).map((p: { t: string }) => bySym.get(p.t)).filter(Boolean)])) : new Set(all);
let failed = 0;
for (const slug of all) {
  if (!need.has(slug)) continue;
  const { d } = pages.get(slug)!;
  try {
    const { closes, meta } = await yahooChart(d.t, from);
    const scale = meta.currency && PENCE.has(meta.currency) ? 0.01 : 1;
    const s = stats(closes, upTo, scale);
    if (!s) throw new Error("too few closes");
    if (BASE[slug] && Math.abs(Math.log(s.px / BASE[slug].p0)) > Math.log(20)) throw new Error(`price ${s.px} far from ${BASE[slug].p0}: units?`);
    if (meta.fiftyTwoWeekLow && meta.fiftyTwoWeekHigh) [s.lo, s.hi] = [meta.fiftyTwoWeekLow * scale, meta.fiftyTwoWeekHigh * scale];
    st.set(slug, s);
  } catch (e) {
    failed++;
    console.warn(`FAIL  ${slug} ${d.t}: ${(e as Error).message}`);
  }
}
const benches = new Map<string, Stats>();
for (const [name, sym] of Object.entries(BENCH)) {
  try {
    const s = stats((await yahooChart(sym, from)).closes, upTo, 1);
    if (s) benches.set(name, s);
  } catch (e) {
    console.warn(`FAIL  benchmark ${name}: ${(e as Error).message}`);
  }
}
const usdPer = new Map<string, number>([["USD", 1]]);
for (const code of new Set(Object.values(CODE))) {
  if (code === "USD") continue;
  try {
    const c = [...(await yahooChart(`USD${code}=X`, from)).closes].filter(([d]) => d <= upTo && new Date(T(d)).getUTCDay() % 6 !== 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    usdPer.set(code, c.at(-1)![1]);
  } catch (e) {
    console.warn(`FAIL  fx ${code}: ${(e as Error).message}`);
  }
}

const ratio = (slug: string) => (st.has(slug) && BASE[slug] ? st.get(slug)!.px / BASE[slug].p0 : null);

let written = 0;
for (const slug of want.length ? want : all) {
  const s = st.get(slug), page = pages.get(slug), b = BASE[slug];
  if (!s || !page || !b) continue;
  let { html } = page;
  const d = page.d, cur: string = d.cur, pd: number = d.pd ?? 2, r = s.px / b.p0;
  const money = (v: number, dp = pd) => `${v < 0 ? MINUS : ""}${cur}${commas(Math.abs(v), dp)}`;
  const day = dayName(s.last);

  // The quote.
  const chg = s.px - s.prev, pct = (s.px / s.prev - 1) * 100;
  const chgAbs = Number(chg.toFixed(pd)) === 0 ? money(0) : `<span class="mv mv--${chg > 0 ? "up" : "down"}">${chg > 0 ? "+" : MINUS}${cur}${commas(Math.abs(chg), pd)}</span>`;
  html = html.replace(/(<span class="co-px"[^>]*>)[^<]*(<\/span>)/, (_, a, c) => a + money(s.px) + c);
  html = html.replace(/(<span class="co-chg"[^>]*>)[\s\S]*?( on the day<\/span>)/, (_, a, c) => `${a}${chgAbs} (${mv(pct, 2)})${c}`);
  html = html.replace(/(<p class="co-quote">[\s\S]*?Close )\d+ \w{3} \d{4}(\.<\/span>)/, (_, a, c) => a + day + c);

  // Key figures.
  const k = kpis(html);
  const mvNow = b.mv0 != null ? b.mv0 * r : null;
  if (mvNow != null) {
    const code = CODE[cur], usd = /, \$[\d.,]+(tn|bn|m)$/;
    const c0 = k.get("Market value")!.chg;
    const c = usd.test(c0) && code && usdPer.has(code) ? c0.replace(usd, () => `, ${big("$", mvNow / usdPer.get(code)!)}`) : c0;
    html = setKpi(html, "Market value", big(cur, mvNow), c);
  }
  if (b.pe0 != null) html = setKpi(html, "P/E, last 12 months", `${(b.pe0 * r).toFixed(1)}x`, null);
  const eq = k.get("Shareholders' equity");
  if (eq && b.pb0 != null) {
    const e = parseBig(eq.level);
    const pb = mvNow != null && e && e > 0 && d.fcur === cur ? mvNow / e : b.pb0 * r;
    html = setKpi(html, "Shareholders' equity", null, `Price to book ${pb.toFixed(1)}x`);
  }
  if (b.dy0 != null && b.dy0 > 0 && /%$/.test(k.get("Dividend yield")?.level ?? "")) html = setKpi(html, "Dividend yield", `${(b.dy0 / r).toFixed(2)}%`, null);
  if (s.lo != null && s.hi != null) html = setKpi(html, "52-week range", `${cur}${commas(Math.round(s.lo), 0)}&ndash;${commas(Math.round(s.hi), 0)}`, `Close ${money(s.px)}`);
  else html = setKpi(html, "52-week range", null, `Close ${money(s.px)}`);

  // Dates in the notes.
  html = html.replace(/(close of )\d+ \w{3} \d{4}(\.<\/p>)/, (_, a, c) => a + day + c);
  html = html.replace(/(<p class="co-src">Yahoo Finance, )\d+ \w{3} \d{4}(\. P\/E on)/, (_, a, c) => a + day + c);
  html = html.replace(/(Yahoo Finance, daily closes to )\d+ \w{3} \d{4}/, (_, a) => a + day);
  html = html.replace(/(to the close of )\d+ \w{3} \d{4}(, without dividends)/, (_, a, c) => a + day + c);

  // Returns: the company, its sector's average among its peers, the benchmark.
  const bench = benches.get(d.bn) ?? null;
  const peerStats = (d.peers as { t: string }[]).map((p) => st.get(bySym.get(p.t) ?? "")).filter((x): x is Stats => !!x);
  const avg = (f: (x: Stats) => number | null) => {
    const v = peerStats.map(f).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, c) => a + c, 0) / v.length : null;
  };
  const row = (label: string, xs: (number | null)[], self = false) => `<tr${self ? ' class="co-ret__self"' : ""}><th scope="row">${label}</th>${xs.map((x) => `<td class="num">${mv(x, 1)}</td>`).join("")}</tr>`;
  html = html.replace(/(<table class="co-ret">[\s\S]*?<tbody>)([\s\S]*?)(<\/tbody>)/, (_, a, body: string, c) => {
    const sector = body.match(/<\/tr><tr><th scope="row">([^<]*average \(\d+\))<\/th>/)?.[1];
    const rows = [row(esc(d.name), [s.r1m, s.r3m, s.ytd, s.r1y], true)];
    if (sector) rows.push(row(sector, [avg((x) => x.r1m), avg((x) => x.r3m), avg((x) => x.ytd), avg((x) => x.r1y)]));
    rows.push(row(esc(d.bn), bench ? [bench.r1m, bench.r3m, bench.ytd, bench.r1y] : [null, null, null, null]));
    return a + rows.join("") + c;
  });

  // Risk.
  const bName = esc(d.bn);
  const v = vol(s.hist), bv = bench ? vol(bench.hist) : null, be = bench ? beta(s.hist, bench.hist) : null, dp = deepest(s.hist);
  const maxClose = Math.max(...s.hist.map((x) => x[1])), below = (s.px / maxClose - 1) * 100;
  const riskItems = [
    ["Volatility, 1 year", v != null ? `${Math.round(v)}%` : "n/a", `Annualised daily moves${bv != null ? `; the ${bName} moved ${Math.round(bv)}%` : ""}`],
    [`Beta to the ${bName}`, be != null ? signed(be, 2).replace(/^\+/, "") : "n/a", "1.0 moves with the market"],
    ["Deepest fall, 1 year", dp.pk ? mv(dp.dd, 1) : "None", dp.pk ? `${dayName(dp.pk)} to ${dayName(dp.tr)}` : "No fall from a high"],
    ["Below its high", Number(below.toFixed(1)) === 0 ? "At its high" : mv(below, 1), "Against the year&rsquo;s highest close"],
  ];
  html = html.replace(/(<ul class="kpi co-risk">)[\s\S]*?(<\/ul>)/, (_, a, c) => `${a}${riskItems.map(([n, l, c]) => `<li class="kpi__item"><span class="kpi__name">${n}</span><span class="kpi__level">${l}</span><span class="kpi__chg">${c}</span></li>`).join("")}${c}`);

  // The page's data.
  d.price = rnd(s.px, pd);
  d.date = s.last;
  d.hist = s.hist.map(([x, y]) => [x, rnd(y, pd)]);
  if (bench) d.bench = bench.hist.map(([x, y]) => [x, rnd(y, 4)]);
  if (d.risk) {
    let hi = 0;
    d.risk.dd = s.hist.map(([x, y]) => ((hi = Math.max(hi, y)), [x, rnd((y / hi - 1) * 100, 2)]));
  }
  for (const p of d.peers as { t: string; pe: number | null; dy: number | null }[]) {
    const ps = bySym.get(p.t), pr = ps ? ratio(ps) : null, pb = ps ? BASE[ps] : null;
    if (!pr || !pb) continue;
    if (pb.pe0 != null && p.pe != null) p.pe = rnd(pb.pe0 * pr, 1);
    if (pb.dy0 != null && p.dy != null) p.dy = rnd(pb.dy0 / pr, 2);
  }
  const eps = d.years?.eps?.at(-1);
  if (Array.isArray(d.pe) && d.pe.length && eps > 0) {
    const pt: [string, number] = [s.last, rnd(s.px / eps, 1)];
    if (d.pe.at(-1)[0].slice(0, 7) === s.last.slice(0, 7)) d.pe[d.pe.length - 1] = pt;
    else d.pe.push(pt);
  }
  html = html.replace(DATA, (_, a, __, c) => a + asJsonScript(d) + c);

  if (html !== page.html) {
    writeFileSync(pageFile(slug), html);
    written++;
  }
}
console.log(`${written} company pages rewritten; ${failed} without prices kept as they were`);
