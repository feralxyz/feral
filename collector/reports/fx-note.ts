// The FX daily analysis (fx/<date>/): written from the FX page's closes (Yahoo Finance, 40 pairs) and
// OECD 3-month rates by fixed rules, no language model. Built on the newest analysis as a template;
// the FX page's "Latest analysis" panel, its archive and the site search are updated too.
//   bun collector/reports/fx-note.ts [YYYY-MM-DD]

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fxData, type Hist, type Pair, type Rates } from "../fx/fx";
import { bars } from "./render";

const ROOT = join(import.meta.dir, "..", "..");
const FX = join(ROOT, "fx");
const SITE = "https://feralmarkets.com";
const DAY = 864e5;
const PEGS = new Set(["usddkk", "usdsar", "usdaed", "usdqar", "usdkwd", "usdhkd"]);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const abs2 = (v: number) => Math.abs(v).toFixed(2);
const sgn = (v: number) => `${v < 0 ? "−" : "+"}${abs2(v)}%`;
const mvSpan = (v: number | null) => (v == null ? `<span class="wm-na">n/a</span>` : `<span class="mv mv--${v < 0 ? "down" : "up"}">${sgn(v)}</span>`);
const list = (a: string[]) => (a.length < 2 ? a.join("") : a.some((x) => x.includes(",")) ? `${a.slice(0, -1).join("; ")}; and ${a[a.length - 1]}` : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface P {
  p: Pair; last: number; d1: number; w1: number | null; m1: number | null; ytd: number | null; z: number;
  hi1m: number; lo1m: number; hi52: number; lo52: number; ma50: number | null; ma200: number | null; atHi: boolean; atLo: boolean; at1mHi: boolean; at1mLo: boolean;
}

function stats(h: Hist, p: Pair, date: string): P | null {
  const s = h.series[p.key];
  const idx: number[] = [];
  h.dates.forEach((d, i) => { if (d <= date && s[i] != null) idx.push(i); });
  if (idx.length < 60) return null;
  const L = idx[idx.length - 1];
  if (h.dates[L] !== date) return null;
  const v = idx.map((i) => s[i]!), n = v.length, last = v[n - 1];
  const back = (d: string) => { let k = idx.length - 1; while (k >= 0 && h.dates[idx[k]] > d) k--; return k >= 0 ? v[k] : null; };
  const pct = (b: number | null) => (b ? (last / b - 1) * 100 : null);
  const mb = new Date(date + "T12:00:00Z"); mb.setUTCMonth(mb.getUTCMonth() - 1);
  const rets = v.slice(-61).map((x, i, a) => (i ? Math.log(x / a[i - 1]) : 0)).slice(1);
  const sd = Math.sqrt(rets.slice(0, -1).reduce((a, r) => a + r * r, 0) / (rets.length - 1)) * 100;
  const d1 = (last / v[n - 2] - 1) * 100;
  const m1v = v.slice(-22), y = v.slice(-252);
  const avg = (k: number) => (n >= k ? v.slice(-k).reduce((a, b) => a + b, 0) / k : null);
  return {
    p, last, d1, w1: pct(back(iso(Date.parse(date) - 7 * DAY))), m1: pct(back(iso(mb.getTime()))), ytd: pct(back(`${+date.slice(0, 4) - 1}-12-31`)),
    z: sd ? d1 / sd : 0, hi1m: Math.max(...m1v), lo1m: Math.min(...m1v), hi52: Math.max(...y), lo52: Math.min(...y), ma50: avg(50), ma200: avg(200),
    atHi: last >= Math.max(...y), atLo: last <= Math.min(...y), at1mHi: last >= Math.max(...m1v), at1mLo: last <= Math.min(...m1v),
  };
}

/** The currency's own move against the dollar (a rise in USD/xxx is the currency falling). */
const ccyMove = (x: P) => (x.p.inv ? (1 / (1 + x.d1 / 100) - 1) * 100 : x.d1);
const ccyName: Record<string, string> = {
  EUR: "the euro", JPY: "the yen", GBP: "sterling", CHF: "the Swiss franc", CAD: "the Canadian dollar", AUD: "the Australian dollar", NZD: "the New Zealand dollar",
  SEK: "the Swedish krona", NOK: "the Norwegian krone", PLN: "the zloty", CZK: "the koruna", HUF: "the forint", RON: "the leu", TRY: "the lira", ILS: "the shekel",
  ZAR: "the rand", EGP: "the Egyptian pound", CNY: "the yuan", INR: "the rupee", KRW: "the won", SGD: "the Singapore dollar", TWD: "the Taiwan dollar", IDR: "the rupiah",
  MYR: "the ringgit", THB: "the baht", PHP: "the peso", VND: "the dong", MXN: "the Mexican peso", BRL: "the real", ARS: "the Argentine peso", CLP: "the Chilean peso",
  COP: "the Colombian peso", PEN: "the sol",
};
const fmt = (x: P, v = x.last) => v.toLocaleString("en-US", { minimumFractionDigits: x.p.dec, maximumFractionDigits: x.p.dec });
const pairMove = (x: P) => `${x.p.name} ${x.d1 >= 0.005 ? "rose" : x.d1 <= -0.005 ? "fell" : "was flat"}${Math.abs(x.d1) >= 0.005 ? ` ${abs2(x.d1)}%` : ""} to ${fmt(x)}`;
const mark = (x: P) => (x.atHi ? ", a 52-week high" : x.atLo ? ", a 52-week low" : x.at1mHi ? ", a one-month high" : x.at1mLo ? ", a one-month low" : "");

export function composeFx(date: string, h: Hist, rates: Rates, pairs: Pair[]) {
  const all = pairs.map((p) => stats(h, p, date)).filter(Boolean) as P[];
  const by = (k: string) => all.find((x) => x.p.key === k);
  const dxy = by("dxy");
  if (!dxy) throw new Error(`no dollar index close on ${date}`);
  const free = all.filter((x) => !PEGS.has(x.p.key) && x.p.key !== "dxy");
  const zTop = [...free].sort((a, b) => Math.abs(b.z) - Math.abs(a.z))[0];
  const g10 = all.filter((x) => x.p.group === "major");
  const em = free.filter((x) => !["major", "dollar"].includes(x.p.group));
  const extremes = free.filter((x) => x.atHi || x.atLo);
  const usdUp = free.filter((x) => (x.p.inv ? x.d1 > 0 : x.d1 < 0)).length;

  const strongest = [...free].sort((a, b) => ccyMove(b) - ccyMove(a));
  const best = strongest[0], worst = strongest[strongest.length - 1];
  const nm = (x: P) => ccyName[x.p.ccy ?? ""] ?? x.p.name;
  const title = `Dollar ${dxy.d1 >= 0.15 ? "firms" : dxy.d1 <= -0.15 ? "slips" : "steady"} as ${worst.p.ccy} ${ccyMove(worst) < 0 ? "drops" : "edges"} ${abs2(ccyMove(worst))}%${best && ccyMove(best) > 0.3 ? ` and ${best.p.ccy} gains ${abs2(ccyMove(best))}%` : ""}`;
  const lede = `The dollar index ${dxy.d1 >= 0 ? "rose" : "fell"} ${abs2(dxy.d1)}% to ${fmt(dxy)}${dxy.w1 != null ? `, ${dxy.w1 >= 0 ? "up" : "down"} ${abs2(dxy.w1)}% on the week` : ""}. The dollar gained against ${usdUp} of the ${free.length} free-floating currencies we track; ${nm(worst)} was the weakest, ${ccyMove(worst) < 0 ? "down" : "up"} ${abs2(ccyMove(worst))}%, and ${nm(best)} the strongest, ${ccyMove(best) < 0 ? "down" : "up"} ${abs2(ccyMove(best))}%.`;

  const take: string[] = [];
  if (zTop) take.push(`${pairMove(zTop)}, the largest move in the pack against its own volatility (${zTop.z >= 0 ? "" : "−"}${Math.abs(zTop.z).toFixed(2)} standard deviations).`);
  if (dxy.w1 != null && dxy.m1 != null) take.push(`The dollar index ${dxy.d1 >= 0 ? "rose" : "fell"} ${abs2(dxy.d1)}% on the day and is ${dxy.w1 >= 0 ? "up" : "down"} ${abs2(dxy.w1)}% on the week and ${dxy.m1 >= 0 ? "up" : "down"} ${abs2(dxy.m1)}% on the month.`);
  if (extremes.length) take.push(`${list(extremes.slice(0, 4).map((x) => `${x.p.name} at a 52-week ${x.atHi ? "high" : "low"}`))}.`);
  const bigM = [...free].filter((x) => x.m1 != null).sort((a, b) => Math.abs(b.m1!) - Math.abs(a.m1!))[0];
  if (bigM) take.push(`Over the month the largest move is ${bigM.p.name}, ${bigM.m1! >= 0 ? "up" : "down"} ${abs2(bigM.m1!)}%.`);

  const dollar = [`The dollar index closed at ${fmt(dxy)}, ${dxy.d1 >= 0 ? "up" : "down"} ${abs2(dxy.d1)}% on the day${mark(dxy)}.${dxy.w1 != null ? ` It is ${dxy.w1 >= 0 ? "up" : "down"} ${abs2(dxy.w1)}% on the week, ${dxy.m1! >= 0 ? "up" : "down"} ${abs2(dxy.m1!)}% on the month and ${dxy.ytd! >= 0 ? "up" : "down"} ${abs2(dxy.ytd!)}% this year,` : ""} ${abs2((1 - dxy.last / dxy.hi52) * 100)}% below its 52-week high of ${fmt(dxy, dxy.hi52)}.`];
  const ma = dxy.ma200 ? (dxy.last / dxy.ma200 - 1) * 100 : null;
  if (ma != null) dollar.push(`It trades ${abs2(ma)}% ${ma >= 0 ? "above" : "below"} its 200-day average. Against the ${free.length} free-floating currencies we track, the dollar rose against ${usdUp} and fell against ${free.length - usdUp}.`);

  const g = g10.sort((a, b) => Math.abs(b.d1) - Math.abs(a.d1));
  const majors = [`${cap(list(g.slice(0, 4).map((x) => `${pairMove(x)}${mark(x)}`)))}.`];
  const rest = g.slice(4);
  if (rest.length) majors.push(`${cap(list(rest.map((x) => `${x.p.name} ${sgn(x.d1)}`)))} on the day.${g.filter((x) => x.m1 != null).length ? ` On the month, ${list(g.filter((x) => x.m1 != null).sort((a, b) => Math.abs(b.m1!) - Math.abs(a.m1!)).slice(0, 3).map((x) => `${x.p.name} is ${x.m1! >= 0 ? "up" : "down"} ${abs2(x.m1!)}%`))}.` : ""}`);

  const e = em.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  const emP = [`Among emerging-market currencies, ${list(e.slice(0, 4).map((x) => `${pairMove(x)}${mark(x)}`))}.`];
  const emBest = [...em].sort((a, b) => ccyMove(b) - ccyMove(a));
  if (emBest.length > 4) emP.push(`The strongest against the dollar were ${list(emBest.slice(0, 3).map((x) => `${nm(x)} (${sgn(ccyMove(x))})`))}; the weakest ${list(emBest.slice(-3).reverse().map((x) => `${nm(x)} (${sgn(ccyMove(x))})`))}.`);

  const us = rates.USD;
  const diffs = g10.filter((x) => x.p.ccy && rates[x.p.ccy]).map((x) => ({ x, d: Math.round((rates[x.p.ccy!].rate - us.rate) * 100) }));
  const drivers = us ? [`US 3-month interbank rates stand at ${us.rate.toFixed(2)}% (OECD, latest month). Against that, ${list(diffs.slice(0, 6).map(({ x, d }) => `${x.p.ccy} rates are ${d === 0 ? "level" : `${Math.abs(d)}bp ${d > 0 ? "higher" : "lower"}`}`))}.`, `High-yielders: ${list(em.filter((x) => x.p.ccy && rates[x.p.ccy] && rates[x.p.ccy].rate > us.rate + 3).slice(0, 5).map((x) => `${x.p.ccy} at ${rates[x.p.ccy!].rate.toFixed(2)}% (${sgn(ccyMove(x))} on the day)`)) || "none above the US rate by 3 points"}.`] : [];

  const levels = [...free].sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 8).map((x) => {
    const near = x.atHi || x.at1mHi ? `one-month low ${abs2((1 - x.lo1m / x.last) * 100)}% below at ${fmt(x, x.lo1m)}` : `one-month high ${abs2((x.hi1m / x.last - 1) * 100)}% above at ${fmt(x, x.hi1m)}`;
    const m200 = x.ma200 ? `, 200-day average ${abs2(Math.abs(x.last / x.ma200 - 1) * 100)}% ${x.ma200 > x.last ? "above" : "below"} at ${fmt(x, x.ma200)}` : "";
    return `${x.p.name}: closed ${fmt(x)}${mark(x).replace(/^, a /, ", at a ")}, ${near}${m200}.`;
  });

  return { title, lede, take, dollar, majors, emP, drivers, levels, all, dxy, rates };
}

const GROUPS: [string, string][] = [["dollar", "The dollar"], ["major", "G10 majors"], ["emea", "Europe, the Middle East and Africa"], ["asia", "Asia"], ["latam", "Latin America"]];

function mainHtml(date: string, n: ReturnType<typeof composeFx>, edition: number, prev: string | null) {
  const dateLong = new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const kpiKeys = ["dxy", "eurusd", "usdjpy", "gbpusd", "usdchf", "audusd", "usdcny", "usdmxn", "usdbrl", "usdinr"];
  const kpi = kpiKeys.map((k) => n.all.find((x) => x.p.key === k)).filter(Boolean).map((x) => `<li class="kpi__item"><span class="kpi__name">${esc(x!.p.name)}</span><span class="kpi__level">${fmt(x!)}</span><span class="kpi__chg">${mvSpan(x!.d1)}</span></li>`).join("");
  const sec = (id: string, h: string, body: string) => `<section aria-labelledby="${id}"><h2 id="${id}">${h}</h2>${body}</section>`;
  const ps = (a: string[]) => a.map((x) => `<p>${esc(x)}</p>`).join("");
  const us = n.rates.USD;
  const rateCell = (x: P) => {
    const r = x.p.ccy && n.rates[x.p.ccy];
    if (!r || !us) return `<span class="wm-na">n/a</span>`;
    const d = Math.round((r.rate - us.rate) * 100);
    return `${r.rate < 0 ? "−" : ""}${Math.abs(r.rate).toFixed(2)}%<span>${d === 0 ? "level with" : `${d > 0 ? "+" : "−"}${Math.abs(d)}bp vs`} US</span>`;
  };
  const table = GROUPS.map(([g, label]) => `<tbody><tr class="fx-tab__group"><th scope="rowgroup" colspan="7">${label}</th></tr>${n.all.filter((x) => x.p.group === g).map((x) => `<tr id="fx-row-${x.p.key}"><th scope="row">${esc(x.p.name)}<span>${esc(x.p.quote)}</span></th><td class="num" data-label="Last">${fmt(x)}</td><td class="num" data-label="Day">${mvSpan(x.d1)}</td><td class="num" data-label="Week">${mvSpan(x.w1)}</td><td class="num" data-label="Month">${mvSpan(x.m1)}</td><td class="num" data-label="Year to date">${mvSpan(x.ytd)}</td><td class="num" data-label="3-month rate">${x.p.key === "dxy" ? `<span class="wm-na">n/a</span>` : rateCell(x)}</td></tr>`).join("")}</tbody>`).join("");
  const movers = [...n.all].filter((x) => x.p.key !== "dxy" && !PEGS.has(x.p.key)).sort((a, b) => ccyMove(b) - ccyMove(a));
  const chart = bars({ title: "Against the dollar", caption: `Each currency's own move against the dollar, Yahoo Finance, ${short(date)}.`, rows: [...movers.slice(0, 5), ...movers.slice(-5)].map((x) => ({ label: x.p.ccy!, chg: ccyMove(x) })) });
  const link = (href: string, t: string) => `<a class="link" href="${href}">${t} <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>`;
  return `<main id="main" class="page report fx">
  <div class="wrap">
    <article class="report__grid">
      <header class="page__head">
        <p class="dd__crumbs"><a href="../">FX</a> <span aria-hidden="true">/</span> Daily analysis</p>
        <h1 class="page__title report__title">${esc(n.title)}</h1>
        <p class="lede">${esc(n.lede)}</p>
        <p class="note__meta"><time datetime="${date}">${dateLong}</time><span>Edition ${edition}</span><span>4 min read</span></p>
        <div class="report__share" hidden>
          <button class="btn" type="button" data-share><span class="swap"><span class="swap__a"><svg class="icon" aria-hidden="true"><use href="#i-link"/></svg>Share this analysis</span><span class="swap__b" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>Link copied</span></span></button>
          <p class="report__share-status" role="status" aria-live="polite"></p>
        </div>
      </header>
      <aside class="report__side" aria-labelledby="side-title"><h2 class="report__side-title" id="side-title">The session in numbers</h2><ul class="kpi">${kpi}</ul><p class="report__src">Close and daily change, ${short(date)}, as each pair is quoted. Yahoo Finance.</p></aside>
      <div class="page__body">
${sec("fx-take", "Takeaways", `<ol class="ruled">${n.take.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`)}
${chart}
${sec("fx-dollar", "The dollar", ps(n.dollar))}
${sec("fx-majors", "G10 majors", ps(n.majors))}
${sec("fx-em", "Emerging markets", ps(n.emP))}
${n.drivers.length ? sec("fx-drivers", "Rate differentials", ps(n.drivers)) : ""}
${sec("fx-levels", "Levels that matter", `<ul class="ruled">${n.levels.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`)}
${sec("fx-pairs", "Every pair", `<div class="fx-tab__wrap"><table class="fx-tab"><caption class="visually-hidden">Every pair on ${short(date)}</caption><thead><tr><th scope="col">Pair</th><th scope="col" class="num">Last</th><th scope="col" class="num">Day</th><th scope="col" class="num">Week</th><th scope="col" class="num">Month</th><th scope="col" class="num">Year to date</th><th scope="col" class="num">3-month rate</th></tr></thead>${table}</table></div>`)}
${sec("fx-src", "Sources", `<p>Closes from Yahoo Finance, the last close of each pair's own session; 3-month interbank rates from the OECD, each country's latest month. The text is written from those figures by fixed rules, with no language model. Pegged currencies (the Hong Kong dollar, the Gulf currencies and the Danish krone) are left out of the rankings.</p><p>For information only. Not investment advice.</p>`)}
      </div>
    </article>
    <nav class="report__pager" aria-label="More analyses">${[prev && link(`../${prev}/`, `Previous analysis, ${short(prev)}`), link("../", "The FX page"), link("../../reports/", "Daily close notes")].filter(Boolean).join("")}</nav>
  </div>
</main>`;
}

const fxDates = () => readdirSync(FX).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && existsSync(join(FX, d, "index.html"))).sort();

export async function buildFxNote(date?: string, force = false) {
  const { raw, rates, pairs } = await fxData();
  const nyNow = new Date().toLocaleString("en-CA", { timeZone: "America/New_York", hour12: false });
  const nyDay = nyNow.slice(0, 10), nyHour = +nyNow.slice(12, 14);
  const dxyIdx = raw.dates.filter((d, i) => raw.series.dxy[i] != null && (d < nyDay || (d === nyDay && nyHour >= 17)));
  const day = date ?? dxyIdx[dxyIdx.length - 1];
  if (!force && !date && fxDates().includes(day)) { console.log(`fx/${day}/ exists: nothing to do`); return null; }
  const n = composeFx(day, raw, rates, pairs);
  const dates = fxDates().filter((d) => d !== day), older = dates.filter((d) => d < day), prev = older[older.length - 1] ?? null;
  const tpl = readFileSync(join(FX, dates[dates.length - 1], "index.html"), "utf8");
  const edition = older.length + 1 + 41; // 29 copied analyses, the 4 Dec one edition 70
  let html = tpl.slice(0, tpl.indexOf("<main")) + mainHtml(day, n, edition, prev) + tpl.slice(tpl.indexOf("</main>") + 7);
  const full = `${n.title}: Feral FX analysis, ${short(day)}`;
  const made = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const set = (re: RegExp, v: string) => { html = html.replace(re, () => v); };
  set(/<title>[\s\S]*?<\/title>/, `<title>${esc(full)}</title>`);
  for (const [re, v] of [
    [/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(n.lede)}">`],
    [/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${SITE}/fx/${day}/">`],
    [/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${SITE}/fx/${day}/">`],
    [/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(full)}">`],
    [/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(n.lede)}">`],
    [/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${SITE}/og-image.png">`],
    [/<meta property="article:published_time" content="[^"]*">/, `<meta property="article:published_time" content="${made}">`],
    [/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${esc(full)}">`],
    [/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${esc(n.lede)}">`],
  ] as [RegExp, string][]) set(re, v);
  set(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Article", headline: n.title, description: n.lede, datePublished: made, dateModified: made, inLanguage: "en", author: { "@type": "Organization", name: "Feral", url: SITE }, mainEntityOfPage: `${SITE}/fx/${day}/` }).replace(/</g, "\\u003c")}</script>`);
  mkdirSync(join(FX, day), { recursive: true });
  writeFileSync(join(FX, day, "index.html"), html);

  if (prev) {
    const f = join(FX, prev, "index.html");
    let p = readFileSync(f, "utf8");
    if (!p.includes(`href="../${day}/"`)) {
      p = p.replace(/(<nav class="report__pager"[^>]*>(?:\s*<a class="link" href="\.\.\/\d{4}-\d{2}-\d{2}\/">Previous[\s\S]*?<\/a>)?)/, (m) => m + `<a class="link" href="../${day}/">Next analysis, ${short(day)} <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>`);
      writeFileSync(f, p);
    }
  }

  // the FX page: the latest panel and the archive
  const idx = join(FX, "index.html");
  let h = readFileSync(idx, "utf8");
  const dateLong = new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  h = h.replace(/(<section class="fx-latest" aria-labelledby="fx-latest-t"><h2 class="visually-hidden" id="fx-latest-t">Latest analysis<\/h2>)<article>[\s\S]*?<\/article>/, (_, a) => `${a}<article><h3 class="note__title fx-latest__title"><a href="${day}/">${esc(n.title)}</a></h3><p class="fx-latest__sum">${esc(n.lede)}</p><p class="note__meta"><time datetime="${day}">${dateLong}</time><span>Edition ${edition}</span><span>4 min read</span></p><a class="btn" href="${day}/">Read the analysis <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a></article>`);
  const d = new Date(day + "T12:00:00Z");
  const li = `<li><a href="${day}/"><time datetime="${day}">${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</time><span class="note-list__title">${esc(n.title)}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a></li>`;
  h = h.replace(new RegExp(`<li><a href="${day}/"><time[\\s\\S]*?</li>`), "");
  const ym = day.slice(0, 7);
  if (h.includes(`id="fx-m-${ym}"`)) h = h.replace(new RegExp(`(<h3 id="fx-m-${ym}">[^<]*</h3><ol class="note-list">)`), (m) => m + li);
  else h = h.replace(/(<h2 id="fx-arch-t">Every analysis<\/h2><div class="archive">)/, (m) => `${m}<section class="archive__month" aria-labelledby="fx-m-${ym}"><h3 id="fx-m-${ym}">${d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</h3><ol class="note-list">${li}</ol></section>`);
  writeFileSync(idx, h);

  // site search
  const sf = join(ROOT, "public", "assets", "js", "search-index.js");
  if (existsSync(sf)) {
    let s = readFileSync(sf, "utf8");
    const u = `fx/${day}/`;
    s = s.replace(new RegExp(`\\{g:"[^"]*",t:"[^"]*",m:"[^"]*",u:"${u}",k:"[^"]*"\\},`), "");
    const at = s.search(/\{g:"[^"]*",t:"[^"]*",m:"[^"]*",u:"fx\/\d{4}-\d{2}-\d{2}\/"/);
    if (at >= 0) {
      const g = s.slice(at).match(/^\{g:"([^"]*)"/)![1];
      s = s.slice(0, at) + `{g:${JSON.stringify(g)},t:${JSON.stringify(n.title)},m:"${short(day)}",u:"${u}",k:"${dateLong} ${short(day)} FX daily analysis"},` + s.slice(at);
      writeFileSync(sf, s);
    }
  }
  console.log(`fx/${day}/: ${n.title}`);
  return day;
}

if (import.meta.main) {
  const a = process.argv.slice(2).find((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
  await buildFxNote(a);
}
