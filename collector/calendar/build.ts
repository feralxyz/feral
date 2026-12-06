// Refreshes the calendar's week pages (calendar/week/<monday>/) from the publishers' schedules:
//   bun collector/calendar/build.ts              this week and the five after it, with earnings
//   bun collector/calendar/build.ts --no-earnings  without the ~2,100 Yahoo lookups
// Run daily by .github/workflows/calendar.yml, which commits the pages. The rolling /calendar/ page
// is built from the week pages at deploy (calendar-index.ts).
//
// Rules: days before today are never rewritten, except to fill an empty Actual cell: a US release
// FRED now has, or a company's reported EPS and first-session move (the last three weeks).
// From today on, the rows of every fetcher that worked are replaced by its new rows (keeping a
// Previous or Estimate figure the new row lacks); rows of a fetcher that failed, and of events with
// no fetcher (one-off events), stay as they are. The Sources list dates each source that worked today.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { centralBanks, earnings, ecbSpeeches, eurostat, fed, fomc, nbs, ons, rules, spglobal, treasury, usReleases, type Ev } from "./sources";
import { quoteSummary } from "../../api/yahoo";
import { yahooChart } from "../yahoo";

const ROOT = join(import.meta.dir, "..", "..");
const WEEKS = join(ROOT, "calendar", "week");
const DAY = 864e5;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const at = (d: string) => Date.parse(d + "T12:00:00Z");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
const short = (d: string) => `${new Date(at(d)).getUTCDate()} ${MON[new Date(at(d)).getUTCMonth()]} ${d.slice(0, 4)}`;
const monday = (d: string) => iso(at(d) - ((new Date(at(d)).getUTCDay() + 6) % 7) * DAY);
const nyNow = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());

/** Which names in a page's Sources list each fetcher dates. */
const FETCHERS: { name: string; run: (from: string, to: string) => Promise<Ev[]> | Ev[]; sources: string[] }[] = [
  { name: "us", run: usReleases, sources: ["Bureau of Labor Statistics", "Bureau of Economic Analysis", "Census Bureau", "Department of Labor", "Federal Reserve, G.17", "University of Michigan", "FRED, figures"] },
  { name: "treasury", run: treasury, sources: ["US Treasury, TreasuryDirect"] },
  { name: "fed", run: fed, sources: ["Federal Reserve, calendar"] },
  { name: "fomc", run: fomc, sources: ["Federal Reserve, FOMC", "Federal Reserve, blackout policy"] },
  { name: "cb", run: centralBanks, sources: ["European Central Bank", "Bank of England", "Bank of Japan"] },
  { name: "eurostat", run: eurostat, sources: ["Eurostat"] },
  { name: "ons", run: ons, sources: ["Office for National Statistics"] },
  { name: "rules", run: rules, sources: ["NYSE", "Cboe, expiration calendar", "S&P Dow Jones Indices", "The Conference Board", "People's Bank of China", "ISM"] },
  { name: "spglobal", run: spglobal, sources: ["S&P Global PMI"] },
  { name: "nbs", run: nbs, sources: ["National Bureau of Statistics of China"] },
  { name: "ecb-speeches", run: ecbSpeeches, sources: ["European Central Bank, speeches"] },
];
const EARNINGS_SOURCES = ["Yahoo Finance, US earnings", "Yahoo Finance, European earnings", "Yahoo Finance, Asian earnings and market caps"];

// ---------------- rows ----------------

interface Row { date: string; key: string; src: string; title: string; type: string; sort: number; prior: string; actual: string; imp: string; html: string }

const clock = (utc: string, tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(utc)).replace(/\s?AM$/, " am").replace(/\s?PM$/, " pm");
const nyMinutes = (utc: string) => { const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(utc)).split(":").map(Number); return h * 60 + m; };
const WHEN_SORT: Record<string, number> = { "All day": -1, "Before open": 570, "After close": 960, "Time not given": 1440 };

/** Matches the same event across runs: earnings by company, the rest by publisher, day and the title before its period. */
const keyOf = (type: string, src: string, title: string, date: string) => (type === "earnings" ? `e|${title.split(", ").pop()!.toUpperCase()}` : `${src}|${date}|${title.split(",")[0].toLowerCase().trim()}`);

function render(e: Ev, imp = e.imp, prior = e.prior ?? "", actual = e.actual ?? ""): Row {
  const time = e.utc
    ? `<td class="cl__ny"><time datetime="${e.utc}">${clock(e.utc, "America/New_York")}</time></td><td class="cl__md">${clock(e.utc, "Europe/Madrid")}</td>`
    : `<td class="cl__ny" colspan="2">${e.when ?? "Time not given"}</td>`;
  const ev = e.type === "earnings" || !e.href ? esc(e.title) : `<a class="cl__src" href="${esc(e.href)}">${esc(e.title)}</a>`;
  const tags = e.tags?.length ? `<span class="cl__tags">${e.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}</span>` : "";
  const typeLabel = e.type === "macro" ? "Macro" : e.type === "market" ? "Market structure" : "Earnings";
  const html = `<tr class="cl__row" data-type="${e.type}" data-region="${esc(e.region)}"${e.er ? ` data-er="${e.er}"` : ""} data-imp="${imp}">${time}<th scope="row"><span class="cl__ev">${ev}</span><span class="cl__meta"><span class="cl__mregion">${esc(e.region)}. </span>${esc(e.src)}</span>${tags}</th><td class="cl__region">${esc(e.region)}</td><td class="cl__type"><span class="tag">${typeLabel}</span></td><td class="cl__imp" data-imp="${imp}">${imp}</td><td class="cl__prior" data-label="${e.priorLabel ?? "Previous"}">${prior}</td><td class="cl__actual" data-label="Actual">${actual}</td></tr>`;
  return { date: e.date, key: keyOf(e.type, e.src, e.title, e.date), src: e.src, title: e.title, type: e.type, sort: e.utc ? nyMinutes(e.utc) : WHEN_SORT[e.when ?? "Time not given"] ?? 1440, prior, actual, imp, html };
}

function parseRows(page: string): Row[] {
  const out: Row[] = [];
  for (const g of page.matchAll(/<tbody class="cl__day-group" id="d-(\d{4}-\d{2}-\d{2})"[^>]*>([\s\S]*?)<\/tbody>/g)) {
    for (const r of g[2].matchAll(/<tr class="cl__row"[\s\S]*?<\/tr>/g)) {
      const html = r[0];
      // "Yahoo Finance. After the local close": the publisher is before the note
      const src = unesc(html.match(/<span class="cl__mregion">[^<]*<\/span>([^<]*)<\/span>/)?.[1] ?? "").replace(/\. [A-Z].*$/, "");
      const title = unesc((html.match(/<span class="cl__ev">([\s\S]*?)<\/span>/)?.[1] ?? "").replace(/<[^>]+>/g, ""));
      const type = html.match(/data-type="([^"]+)"/)?.[1] ?? "macro";
      const dt = html.match(/<time datetime="([^"]+)"/)?.[1];
      const when = html.match(/<td class="cl__ny" colspan="2">([^<]*)</)?.[1] ?? "Time not given";
      out.push({ date: g[1], key: keyOf(type, src, title, g[1]), src, title, type, sort: dt ? nyMinutes(dt) : WHEN_SORT[when] ?? 1440, prior: html.match(/<td class="cl__prior"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? "", actual: html.match(/<td class="cl__actual"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? "", imp: html.match(/data-imp="([^"]+)"/)?.[1] ?? "Medium", html });
    }
  }
  return out;
}

const TYPE_ORDER: Record<string, number> = { market: 0, macro: 1, earnings: 2 };
function table(week: string, rows: Row[]) {
  const days = [...new Set(rows.map((r) => r.date))].sort();
  const groups = days.map((d) => {
    const dr = rows.filter((r) => r.date === d).sort((a, b) => a.sort - b.sort || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || a.title.localeCompare(b.title));
    const label = `${DOW[new Date(at(d)).getUTCDay()]} ${new Date(at(d)).getUTCDate()} ${MON[new Date(at(d)).getUTCMonth()]}`;
    return `<tbody class="cl__day-group" id="d-${d}" data-day="${d}" data-week="${week}"><tr class="cl__day"><th scope="rowgroup" colspan="8" data-label="${label}">${label}</th></tr>${dr.map((r) => r.html).join("")}</tbody>`;
  });
  return `<table class="cl__table" aria-label="Week of ${short(week)}"><thead><tr><th scope="col">New York</th><th scope="col">Madrid</th><th scope="col">Event</th><th scope="col">Region</th><th scope="col">Type</th><th scope="col">Importance</th><th scope="col">Previous</th><th scope="col">Actual</th></tr></thead>${groups.join("")}</table>`;
}

// ---------------- pages ----------------

function updated() {
  const d = new Date();
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day} ${MON[+p.month - 1]} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toLowerCase()} ET`;
}

function fromTemplate(tpl: string, oldWeek: string, week: string) {
  const sOld = short(oldWeek), sNew = short(week);
  const dOld = new Date(at(oldWeek)), dNew = new Date(at(week));
  const longOld = `Monday ${dOld.getUTCDate()} ${MONTH[dOld.getUTCMonth()]} ${dOld.getUTCFullYear()}`, longNew = `Monday ${dNew.getUTCDate()} ${MONTH[dNew.getUTCMonth()]} ${dNew.getUTCFullYear()}`;
  const hOld = `Week of ${dOld.getUTCDate()} ${MON[dOld.getUTCMonth()]}<`, hNew = `Week of ${dNew.getUTCDate()} ${MON[dNew.getUTCMonth()]}<`;
  return tpl.split(`/calendar/week/${oldWeek}/`).join(`/calendar/week/${week}/`).split(sOld).join(sNew).split(longOld).join(longNew).split(hOld).join(hNew);
}

function pager(week: string, has: (w: string) => boolean) {
  const arrow = `<svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg>`;
  const prev = iso(at(week) - 7 * DAY), next = iso(at(week) + 7 * DAY);
  return `<nav class="report__pager" aria-label="More weeks">${has(prev) ? `<a class="link" href="../${prev}/">Week of ${short(prev)} ${arrow}</a>` : ""}${has(next) ? `<a class="link" href="../${next}/">Week of ${short(next)} ${arrow}</a>` : ""}<a class="link" href="../../">The calendar, five weeks ahead ${arrow}</a></nav>`;
}

function dateSources(page: string, names: Set<string>, today: string) {
  return page.replace(/<li>(<a [^>]*>([^<]*)<\/a>|<span class="cl__srcname">([^<]*)<\/span>)<span>[^<]*<\/span><\/li>/g, (m, a, n1, n2) => (names.has(unesc(n1 ?? n2)) ? `<li>${a}<span>${today}</span></li>` : m));
}

// ---------------- earnings results: EPS and the first session's move ----------------

const BENCH: Record<string, [string, string]> = {
  US: ["^GSPC", "S&P 500"], UK: ["^STOXX", "STOXX Europe 600"], Switzerland: ["^STOXX", "STOXX Europe 600"], Denmark: ["^STOXX", "STOXX Europe 600"], Sweden: ["^STOXX", "STOXX Europe 600"],
  Norway: ["^STOXX", "STOXX Europe 600"], Poland: ["^STOXX", "STOXX Europe 600"], "Euro area": ["^STOXX", "STOXX Europe 600"], Japan: ["^N225", "Nikkei 225"], Taiwan: ["^TWII", "TAIEX"],
  "South Korea": ["^KS11", "KOSPI"], "Hong Kong": ["^HSI", "Hang Seng"], China: ["^HSI", "Hang Seng"], India: ["^NSEI", "Nifty 50"],
};
const TZ: Record<string, string> = { us: "America/New_York", europe: "Europe/London", asia: "Asia/Tokyo" };
const mvHtml = (v: number) => `<span class="mv mv--${v < 0 ? "down" : "up"}">${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}%</span>`;

/** Fills the Actual cell of earnings already reported (the last three weeks): Yahoo's reported EPS and
 *  the first session's move against the market's index, as the pages show them. Rows Yahoo has no
 *  figure for yet stay empty and are tried again the next day. */
async function fillEarnings(rows: Row[], today: string) {
  const since = iso(at(today) - 21 * DAY);
  const todo = rows.filter((r) => r.type === "earnings" && !r.actual && r.date < today && r.date >= since);
  const charts = new Map<string, Map<string, number> | null>();
  const closes = async (s: string) => {
    if (!charts.has(s)) charts.set(s, await yahooChart(s, Math.floor(at(since) / 1000) - 10 * 86400).then((c) => c.closes).catch(() => null));
    return charts.get(s)!;
  };
  const move = (c: Map<string, number>, day: string) => {
    const days = [...c.keys()].sort();
    const i = days.findIndex((d) => d >= day);
    return i > 0 ? { day: days[i], pct: (c.get(days[i])! / c.get(days[i - 1])! - 1) * 100 } : null;
  };
  let n = 0;
  for (const r of todo) {
    const t = r.title.split(", ").pop()!;
    const er = r.html.match(/data-er="([^"]+)"/)?.[1] ?? "us";
    const region = r.html.match(/data-region="([^"]+)"/)?.[1] ?? "US";
    try {
      const q = await quoteSummary(t, ["earningsHistory", "financialData"]);
      const h = (q?.earningsHistory?.history ?? []).filter((x: any) => x?.epsActual?.raw != null && x?.quarter?.raw);
      // the quarter this report covers: the latest that ended before the report, within four months
      const last = h.sort((a: any, b: any) => b.quarter.raw - a.quarter.raw).find((x: any) => { const end = iso(x.quarter.raw * 1000); return end < r.date && at(r.date) - at(end) < 125 * DAY; });
      if (!last) continue;
      // the first session that could react: the next one after a report after the close, else the report day
      const after = (er === "us" && r.sort >= 960 && r.sort < 1440) || /After the local close/.test(r.html);
      const localToday = new Intl.DateTimeFormat("en-CA", { timeZone: TZ[er] ?? TZ.us }).format(new Date());
      const c = await closes(t);
      if (!c) continue;
      const own = move(c, after ? iso(at(r.date) + DAY) : r.date);
      if (!own || own.day >= localToday) continue; // the session has not closed yet
      const [bs, bn] = BENCH[region] ?? BENCH.US;
      const bc = await closes(bs);
      const bench = bc ? move(bc, own.day) : null;
      const eps = +last.epsActual.raw;
      const cur = q?.financialData?.financialCurrency && q.financialData.financialCurrency !== "USD" ? ` ${q.financialData.financialCurrency}` : er === "us" ? "" : " USD";
      const act = `<a class="cl__act" href="https://finance.yahoo.com/quote/${esc(t)}/financials/">EPS ${eps < 0 ? "−" : ""}${Math.abs(eps).toFixed(2)}${cur} <svg class="icon" aria-hidden="true"><use href="#i-arrow-up-right"/></svg></a><span class="cl__react"><span class="cl__rlabel">First session</span> ${mvHtml(own.pct)}${bench && bench.day === own.day ? `<span class="cl__bench">, ${esc(bn)} ${mvHtml(bench.pct)}</span>` : ""}</span>`;
      r.actual = act;
      r.html = r.html.replace(/<td class="cl__actual" data-label="Actual"><\/td>/, `<td class="cl__actual" data-label="Actual">${act}</td>`);
      n++;
    } catch {
      // tried again tomorrow
    }
  }
  console.log(`earnings results: ${n} of ${todo.length} filled`);
}
// ---------------- run ----------------

const noEarnings = process.argv.includes("--no-earnings");
const today = nyNow();
const first = monday(today);
// this week and the six after it (on a weekend the coming week is the first full one)
const weeks = Array.from({ length: 7 }, (_, i) => iso(at(first) + i * 7 * DAY));
const from = first, to = iso(at(weeks[weeks.length - 1]) + 6 * DAY);

const fresh: Ev[] = [];
const okSources = new Set<string>(), okSrc = new Set<string>();
let failed = 0;
for (const f of FETCHERS) {
  try {
    const ev = await f.run(from, to);
    fresh.push(...ev);
    f.sources.forEach((s) => okSources.add(s));
    ev.forEach((e) => okSrc.add(e.src));
    console.log(`${f.name}: ${ev.length}`);
  } catch (e) { failed++; console.error(`${f.name}: FAILED ${(e as Error).message}`); }
}
if (!noEarnings) {
  try {
    const ev = await earnings(from, to, quoteSummary);
    fresh.push(...ev);
    EARNINGS_SOURCES.forEach((s) => okSources.add(s));
    okSrc.add("Yahoo Finance");
    console.log(`earnings: ${ev.length}`);
  } catch (e) { failed++; console.error(`earnings: FAILED ${(e as Error).message}`); }
}

const existing = new Set(existsSync(WEEKS) ? readdirSync(WEEKS) : []);
const has = (w: string) => existing.has(w) || weeks.includes(w);
const newest = [...existing].sort().pop()!;
const template = readFileSync(join(WEEKS, newest, "index.html"), "utf8");

// old rows of every week touched, to carry figures across and find moved earnings
const pages = new Map<string, string>();
const oldRows: Row[] = [];
for (const w of weeks) {
  const page = existing.has(w) ? readFileSync(join(WEEKS, w, "index.html"), "utf8") : fromTemplate(template, newest, w).replace(/<table class="cl__table"[\s\S]*?<\/table>/, table(w, []));
  pages.set(w, page);
  if (existing.has(w)) oldRows.push(...parseRows(page));
}
const oldByKey = new Map(oldRows.map((r) => [r.key, r]));
const freshKeys = new Set<string>();

const newRows: Row[] = [];
for (const e of fresh) {
  const k = keyOf(e.type, e.src, e.title, e.date);
  if (freshKeys.has(k)) continue; // the same event twice from one source
  freshKeys.add(k);
  const old = oldByKey.get(k);
  if (e.date < today) {
    // a past day: only fill the Actual of a US release FRED now has a new figure for
    if (old && !old.actual && e.src !== "Yahoo Finance" && e.prior && e.prior !== old.prior && /m\/m|k$|bn|q\/q|^\d/.test(e.prior.replace(/<[^>]+>/g, "")) && FETCHERS[0].sources.includes(e.src)) {
      old.actual = e.prior;
      old.html = old.html.replace(/<td class="cl__actual" data-label="Actual"><\/td>/, `<td class="cl__actual" data-label="Actual">${e.prior}</td>`);
    }
    continue;
  }
  const prior = e.prior || old?.prior || "";
  const keepPrior = old && old.prior && e.prior && old.prior.startsWith(e.prior) ? old.prior : prior; // "Est. EPS 1.74, quarter to Aug 2026"
  newRows.push(render(e, e.type === "earnings" && old ? (old.imp as Ev["imp"]) : e.imp, keepPrior, old?.actual ?? ""));
}

if (!noEarnings) await fillEarnings(oldRows, today);

// keep: past days, and rows of publishers whose fetcher failed, was skipped or does not exist
const kept = oldRows.filter((r) => r.date < today || !okSrc.has(r.src));
const all = [...kept, ...newRows];

const stamp = updated();
for (const w of weeks) {
  const end = iso(at(w) + 6 * DAY);
  const rows = all.filter((r) => r.date >= w && r.date <= end);
  let page = pages.get(w)!;
  page = page.replace(/<table class="cl__table"[\s\S]*?<\/table>/, table(w, rows));
  page = page.replace(/<p class="note__meta">Official schedules\. Updated [^<]*<\/p>/, `<p class="note__meta">Official schedules. Updated ${stamp}.</p>`);
  page = page.replace(/<nav class="report__pager"[\s\S]*?<\/nav>/, pager(w, has));
  page = dateSources(page, okSources, short(today));
  mkdirSync(join(WEEKS, w), { recursive: true });
  writeFileSync(join(WEEKS, w, "index.html"), page);
  console.log(`calendar/week/${w}/: ${rows.length} rows${existing.has(w) ? "" : " (new)"}`);
}
process.exit(failed ? 1 : 0);
