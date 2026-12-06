// The calendar's events, one fetcher per publisher. Each returns events in New York time with
// the publisher's own label; a failing fetcher is reported and its rows already on the pages stay.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fred } from "../fred";
import { fomcCalendar } from "../fed/fed-rates";

export interface Ev {
  date: string; // YYYY-MM-DD, New York date of the event
  utc?: string; // ISO time in UTC when the time is known
  when?: string; // "All day", "Before open", "After close" when there is no time
  type: "macro" | "market" | "earnings";
  region: string;
  imp: "High" | "Medium" | "Low";
  title: string;
  href?: string;
  src: string; // the source label shown under the event
  prior?: string; // HTML for the Previous cell
  priorLabel?: "Previous" | "Estimate";
  actual?: string; // HTML for the Actual cell
  er?: "us" | "europe" | "asia";
  tags?: string[];
}

const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };
const ROOT = join(import.meta.dir, "..", "..");
const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** UTC instant of a wall-clock time in a time zone. */
export function zoned(date: string, hm: string, tz: string) {
  const [y, m, d] = date.split("-").map(Number), [hh, mm] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const parts = Object.fromEntries(f.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asTz = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess - (asTz - guess)).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
const nyDate = (utc: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(utc));
const prevMonth = (date: string, back = 1) => { const t = new Date(date + "T12:00:00Z"); t.setUTCMonth(t.getUTCMonth() - back); return `${MON[t.getUTCMonth()]} ${t.getUTCFullYear()}`; };
const mv = (v: number, dp = 1, unit = "%") => `<span class="mv mv--${v < 0 ? "down" : "up"}">${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(dp)}${unit}</span>`;

// ---------------- US: FRED's release dates (BLS, Census, BEA, Fed G.17, DOL, University of Michigan) ----------------

interface Rel { title: (d: string) => string; src: string; href: string; time: string; imp: Ev["imp"]; series?: string; fmt?: (v: number[], ) => string }
const pctMoM = (a: number[]) => (a.length > 1 ? `${mv((a[a.length - 1] / a[a.length - 2] - 1) * 100)} m/m` : "");
const lastLvl = (unit: string, dp = 0, scale = 1) => (a: number[]) => (a.length ? `${(a[a.length - 1] * scale).toLocaleString("en-US", { maximumFractionDigits: dp, minimumFractionDigits: dp })}${unit}` : "");
const chg = (unit: string, dp = 0, scale = 1) => (a: number[]) => (a.length > 1 ? `${mv((a[a.length - 1] - a[a.length - 2]) * scale, dp, unit)}` : "");

const RELEASES: Record<number, Rel> = {
  10: { title: (d) => `Consumer prices (CPI), ${prevMonth(d)}`, src: "Bureau of Labor Statistics", href: "https://www.bls.gov/cpi/", time: "08:30", imp: "High", series: "CPIAUCSL", fmt: pctMoM },
  50: { title: (d) => `Nonfarm payrolls, ${prevMonth(d)}`, src: "Bureau of Labor Statistics", href: "https://www.bls.gov/ces/", time: "08:30", imp: "High", series: "PAYEMS", fmt: chg("k") },
  46: { title: (d) => `Producer prices (PPI), ${prevMonth(d)}`, src: "Bureau of Labor Statistics", href: "https://www.bls.gov/ppi/", time: "08:30", imp: "Medium", series: "PPIFIS", fmt: pctMoM },
  192: { title: (d) => `Job openings (JOLTS), ${prevMonth(d, 2)}`, src: "Bureau of Labor Statistics", href: "https://www.bls.gov/jlt/", time: "10:00", imp: "Medium", series: "JTSJOL", fmt: lastLvl("m", 2, 0.001) },
  11: { title: (d) => `Employment cost index, Q${Math.floor(((new Date(d).getUTCMonth() + 9) % 12) / 3) + 1} ${new Date(d).getUTCMonth() < 3 ? new Date(d).getUTCFullYear() - 1 : new Date(d).getUTCFullYear()}`, src: "Bureau of Labor Statistics", href: "https://www.bls.gov/eci/", time: "08:30", imp: "Medium" },
  9: { title: (d) => `Retail sales, ${prevMonth(d)}`, src: "Census Bureau", href: "https://www.census.gov/retail/sales.html", time: "08:30", imp: "High", series: "RSAFS", fmt: pctMoM },
  27: { title: (d) => `Housing starts, ${prevMonth(d)}`, src: "Census Bureau", href: "https://www.census.gov/construction/nrc/", time: "08:30", imp: "Medium", series: "HOUST", fmt: lastLvl("k") },
  97: { title: (d) => `New home sales, ${prevMonth(d)}`, src: "Census Bureau", href: "https://www.census.gov/construction/nrs/", time: "10:00", imp: "Medium", series: "HSN1F", fmt: lastLvl("k") },
  95: { title: (d) => `Durable goods orders, ${prevMonth(d)}`, src: "Census Bureau", href: "https://www.census.gov/manufacturing/m3/", time: "08:30", imp: "Medium", series: "DGORDER", fmt: pctMoM },
  53: { title: (d) => `GDP, Q${Math.floor(((new Date(d).getUTCMonth() + 11) % 12) / 3) || 4} ${new Date(d).getUTCMonth() === 0 ? new Date(d).getUTCFullYear() - 1 : new Date(d).getUTCFullYear()}`, src: "Bureau of Economic Analysis", href: "https://www.bea.gov/data/gdp/gross-domestic-product", time: "08:30", imp: "High", series: "A191RL1Q225SBEA", fmt: (a) => (a.length ? `${mv(a[a.length - 1])} q/q saar` : "") },
  54: { title: (d) => `PCE prices, personal income and spending, ${prevMonth(d)}`, src: "Bureau of Economic Analysis", href: "https://www.bea.gov/data/personal-consumption-expenditures-price-index", time: "08:30", imp: "High", series: "PCEPI", fmt: pctMoM },
  51: { title: (d) => `Trade balance, ${prevMonth(d, 2)}`, src: "Bureau of Economic Analysis", href: "https://www.bea.gov/data/intl-trade-investment/international-trade-goods-and-services", time: "08:30", imp: "Medium", series: "BOPGSTB", fmt: (a) => (a.length ? `${a[a.length - 1] < 0 ? "−" : ""}${Math.abs(a[a.length - 1] / 1000).toFixed(1)}bn dollars` : "") },
  13: { title: (d) => `Industrial production, ${prevMonth(d)}`, src: "Federal Reserve, G.17", href: "https://www.federalreserve.gov/releases/g17/current/", time: "09:15", imp: "Medium", series: "INDPRO", fmt: pctMoM },
  180: { title: (d) => `Initial jobless claims, week to ${weekTo(d)}`, src: "Department of Labor", href: "https://www.dol.gov/ui/data.pdf", time: "08:30", imp: "Medium", series: "ICSA", fmt: lastLvl("k", 0, 0.001) },
  91: { title: (d) => `Consumer sentiment, ${MONTH[new Date(d).getUTCMonth()]}, ${new Date(d).getUTCDate() <= 15 ? "preliminary" : "final"} (University of Michigan)`, src: "University of Michigan", href: "https://www.sca.isr.umich.edu/", time: "10:00", imp: "Medium", series: "UMCSENT", fmt: lastLvl("", 1) },
};
function weekTo(d: string) { const t = Date.parse(d + "T12:00:00Z"); const sat = t - ((new Date(t).getUTCDay() + 1) % 7) * DAY; return `${new Date(sat).getUTCDate()} ${MON[new Date(sat).getUTCMonth()]}`; }

export async function usReleases(from: string, to: string): Promise<Ev[]> {
  const key = process.env.FRED_API_KEY?.trim();
  if (!key) throw new Error("FRED_API_KEY is not set");
  const r = await fetch(`https://api.stlouisfed.org/fred/releases/dates?api_key=${key}&file_type=json&realtime_start=${from}&realtime_end=${to}&include_release_dates_with_no_data=true&limit=1000&sort_order=asc`);
  const j: any = await r.json();
  const out: Ev[] = [];
  const priors = new Map<string, number[]>();
  for (const x of j.release_dates ?? []) {
    const rel = RELEASES[x.release_id];
    if (!rel || x.date < from || x.date > to) continue;
    if (rel.series && !priors.has(rel.series)) {
      try { priors.set(rel.series, (await fred(rel.series, { start: iso(Date.now() - 500 * DAY) })).map(([, v]) => v)); } catch { priors.set(rel.series, []); }
    }
    const a = rel.series ? priors.get(rel.series)! : [];
    out.push({ date: x.date, utc: zoned(x.date, rel.time, "America/New_York"), type: "macro", region: "US", imp: rel.imp, title: rel.title(x.date), href: rel.href, src: rel.src, prior: rel.fmt?.(a) ?? "" });
  }
  // The FRED list stops where the agencies have not yet published dates; payrolls fall on the first
  // Friday when BLS has not (in practice it moves for holidays, so only past the published ones).
  return out;
}

// ---------------- US Treasury auctions ----------------
export async function treasury(from: string, to: string): Promise<Ev[]> {
  const up: any[] = await (await fetch("https://www.treasurydirect.gov/TA_WS/securities/upcoming?format=json", { headers: UA })).json();
  const done: any[] = await (await fetch("https://www.treasurydirect.gov/TA_WS/securities/auctioned?format=json&days=400", { headers: UA })).json();
  const out: Ev[] = [];
  for (const a of up) {
    if (!["Note", "Bond", "TIPS"].includes(a.securityType) && !(a.type === "TIPS")) continue;
    const date = String(a.auctionDate || a.competitiveAuctionCloseDate || "").slice(0, 10);
    if (!date || date < from || date > to) continue;
    const term = a.securityTerm as string; // "3-Year", "9-Year 11-Month"
    const kind = a.type === "TIPS" || a.inflationIndexSecurity === "Yes" ? "TIPS" : a.securityType === "Bond" ? "bond" : "note";
    const label = `${term.toLowerCase().replace(/-/g, "-").replace(" ", " ")} ${kind} auction${a.reopening === "Yes" ? ", reopening" : ""}`;
    const prev = done.filter((d) => d.securityTerm === term && d.securityType === a.securityType && d.highYield && d.auctionDate).sort((x, y) => y.auctionDate.localeCompare(x.auctionDate))[0];
    const close = (a.competitiveAuctionCloseTime || a.closingTimeCompetitive)?.match(/(\d{1,2}):(\d{2}) ([AP]M)/);
    const hm = close ? `${(+close[1] % 12) + (close[3] === "PM" ? 12 : 0)}:${close[2]}` : "13:00";
    out.push({ date, utc: zoned(date, hm, "America/New_York"), type: "macro", region: "US", imp: "Medium", title: label.charAt(0).toUpperCase() + label.slice(1), href: "https://www.treasurydirect.gov/auctions/upcoming/", src: "US Treasury, TreasuryDirect", prior: prev ? `${(+prev.highYield).toFixed(3)}%` : "" });
  }
  return out;
}

// ---------------- Federal Reserve: FOMC, speeches, blackout ----------------
export async function fed(from: string, to: string): Promise<Ev[]> {
  const raw = (await (await fetch("https://www.federalreserve.gov/json/calendar.json", { headers: UA })).text()).replace(/^﻿/, "");
  const j = JSON.parse(raw);
  const out: Ev[] = [];
  const who = /(Vice Chair for Supervision|Vice Chair|Chair|Governor) ([A-Z][\w.]+(?: [A-Z]\.)?(?: [A-Z][\w-]+)+)/;
  for (const e of j.events ?? []) {
    // the feed gives "month": "2026-12" and "days": "11" (sometimes a range or list: take the first)
    const day = String(e.days ?? "").match(/\d+/)?.[0];
    const date = e.month && day ? `${e.month}-${day.padStart(2, "0")}` : toIso(e.date);
    if (!date || date < from || date > to) continue;
    const title: string = e.title ?? "";
    const t = (e.time ?? "").match(/(\d{1,2}):(\d{2}) ([ap])\.m\./i);
    const utc = t ? zoned(date, `${(+t[1] % 12) + (t[3].toLowerCase() === "p" ? 12 : 0)}:${t[2]}`, "America/New_York") : undefined;
    if (/FOMC Meeting/i.test(title)) continue; // from the FOMC calendar below
    if (/FOMC Minutes/i.test(title)) { out.push({ date, utc: utc ?? zoned(date, "14:00", "America/New_York"), type: "macro", region: "US", imp: "High", title: "FOMC minutes", href: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", src: "Federal Reserve, FOMC" }); continue; }
    const m = title.match(who);
    if (!m || !/Speech|Testimony|Discussion|Remarks/i.test(title)) continue;
    const kind = /Testimony/i.test(title) ? "Testimony" : /Discussion/i.test(title) ? "Discussion" : "Speech";
    out.push({ date, utc, when: utc ? undefined : "All day", type: "macro", region: "US", imp: m[1] === "Chair" ? "High" : m[1] === "Governor" ? "Low" : "Medium", title: `${kind} by Fed ${m[1]} ${m[2]}`, href: "https://www.federalreserve.gov/newsevents/calendar.htm", src: "Federal Reserve, calendar" });
  }
  return out;
}
function toIso(s: any): string | null {
  if (!s) return null;
  const d = new Date(typeof s === "string" ? s.replace(/(\d+)\/(\d+)\/(\d+)/, "$3-$1-$2") : s);
  return isNaN(+d) ? null : iso(d.getTime() + 12 * 3600e3);
}

/** FOMC decisions, press conferences and blackout periods from the Fed's FOMC calendar page. */
export async function fomc(from: string, to: string): Promise<Ev[]> {
  const meetings = (await fomcCalendar()).map((m) => m.end);
  const out: Ev[] = [];
  for (const end of meetings) {
    const href = "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm";
    if (end >= from && end <= to) {
      out.push({ date: end, utc: zoned(end, "14:00", "America/New_York"), type: "macro", region: "US", imp: "High", title: "FOMC rate decision", href, src: "Federal Reserve, FOMC" });
      out.push({ date: end, utc: zoned(end, "14:30", "America/New_York"), type: "macro", region: "US", imp: "High", title: "Fed Chair press conference", href, src: "Federal Reserve, FOMC" });
    }
    // blackout: from the second Saturday before the meeting's first day to midnight after it ends
    const start = iso(Date.parse(end) - DAY);
    const sat = Date.parse(start) - ((new Date(start).getUTCDay() + 1) % 7) * DAY - 7 * DAY;
    const b0 = iso(sat), b1 = iso(Date.parse(end) + DAY);
    const bl = "https://www.federalreserve.gov/monetarypolicy/files/FOMC_ExtCommunicationStaff.pdf";
    if (b0 >= from && b0 <= to) out.push({ date: b0, when: "All day", type: "market", region: "US", imp: "Low", title: `Fed blackout period begins, until ${new Date(b1).getUTCDate()} ${MON[new Date(b1).getUTCMonth()]}`, href: bl, src: "Federal Reserve, blackout policy" });
    if (end >= from && end <= to) out.push({ date: end, when: "All day", type: "market", region: "US", imp: "Low", title: "Fed blackout period ends at midnight", href: bl, src: "Federal Reserve, blackout policy" });
  }
  return out;
}

/** ECB, Bank of England and Bank of Japan decisions (dates in collector/fed/cb-meta.json). */
export function centralBanks(from: string, to: string): Ev[] {
  const meta = JSON.parse(readFileSync(join(import.meta.dir, "..", "fed", "cb-meta.json"), "utf8"));
  const out: Ev[] = [];
  const add = (dates: string[] | undefined, mk: (d: string) => Ev[]) => (dates ?? []).filter((d) => d >= from && d <= to).forEach((d) => out.push(...mk(d)));
  const m = meta.meetings ?? {};
  const pick = (k: string) => m[k === "ecb" ? "ECB" : k === "boe" ? "BoE" : "BoJ"] as string[] | undefined;
  const dates = (x: string[] | undefined) => x ?? [];
  add(dates(pick("ecb")), (d) => [
    { date: d, utc: zoned(d, "14:15", "Europe/Berlin"), type: "macro", region: "Euro area", imp: "High", title: "ECB rate decision", href: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html", src: "European Central Bank" },
    { date: d, utc: zoned(d, "14:45", "Europe/Berlin"), type: "macro", region: "Euro area", imp: "High", title: "ECB press conference", href: "https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html", src: "European Central Bank" },
  ]);
  add(dates(pick("boe")), (d) => [{ date: d, utc: zoned(d, "12:00", "Europe/London"), type: "macro", region: "UK", imp: "High", title: "Bank of England rate decision and minutes", href: "https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates", src: "Bank of England" }]);
  // the Bank of Japan announces around midday Tokyo time, late evening the day before in New York
  add(dates(pick("boj")), (d) => { const utc = zoned(d, "12:00", "Asia/Tokyo"); return [{ date: nyDate(utc), utc, type: "macro", region: "Japan", imp: "High", title: "Bank of Japan rate decision", href: "https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm", src: "Bank of Japan" }]; });
  return out;
}

// ---------------- Eurostat: euro indicators ----------------
const EUROSTAT: [RegExp, string, Ev["imp"]][] = [
  [/flash estimate.*euro area inflation|HICP.*flash|Flash estimate - euro area inflation/i, "HICP inflation, flash", "High"],
  [/^HICP|Harmonised index of consumer prices|Inflation/i, "HICP inflation, final", "Medium"],
  [/GDP.*flash|Preliminary flash/i, "GDP, preliminary flash", "High"],
  [/GDP main aggregates|GDP and employment/i, "GDP, update", "Medium"],
  [/Unemployment/i, "Unemployment rate", "Medium"],
  [/Retail trade|Volume of retail/i, "Retail sales", "Medium"],
  [/Industrial production/i, "Industrial production", "Medium"],
];
export async function eurostat(from: string, to: string): Promise<Ev[]> {
  const q = `start=${from}T00:00:00Z&end=${iso(Date.parse(to) + DAY)}T00:00:00Z&timeZone=UTC&theme=&category=&keywords=&isEuroindicator=true&authorInclude=&authorExclude=`;
  const r = await fetch(`https://ec.europa.eu/eurostat/o/calendars/eventsJson?${q}`, { headers: { ...UA, Accept: "application/json", "X-Requested-With": "XMLHttpRequest" } });
  const j: any[] = await r.json();
  const out: Ev[] = [];
  for (const e of j) {
    if (!e.euroind) continue;
    const hit = EUROSTAT.find(([re]) => re.test(e.title));
    if (!hit) continue;
    // the feed gives Luxembourg wall-clock time marked as UTC (11:00 for an 11:00 CET release)
    const [d0, t0] = String(e.start).replace(/Z$/, "").split("T");
    const at = new Date(zoned(d0, t0.slice(0, 5), "Europe/Luxembourg"));
    const date = nyDate(at.toISOString());
    const per = (e.period as string | undefined)?.replace(/^Q(\d)\/(\d{4})$/, "Q$1 $2").replace(/^([A-Z][a-z]+) (\d{4})$/, (_, m, y) => `${m.slice(0, 3)} ${y}`);
    out.push({ date, utc: at.toISOString().replace(/\.\d{3}Z$/, "+00:00"), type: "macro", region: "Euro area", imp: hit[2], title: `${hit[1]}${per ? `, ${per}` : ""}`, href: "https://ec.europa.eu/eurostat/web/euro-indicators", src: "Eurostat" });
  }
  return out;
}

// ---------------- ONS: UK releases ----------------
const ONS: [RegExp, string, Ev["imp"]][] = [
  [/^Consumer price inflation, UK:/i, "Consumer prices (CPI)", "High"],
  [/^GDP monthly estimate, UK:/i, "GDP, monthly", "High"],
  [/^GDP first quarterly estimate, UK:/i, "GDP, first estimate", "High"],
  [/^Quarterly national accounts, UK:/i, "GDP, final estimate", "Medium"],
  [/^Retail sales, Great Britain:/i, "Retail sales", "Medium"],
  [/^Labour market overview, UK:/i, "Labour market", "High"],
];
export async function ons(from: string, to: string): Promise<Ev[]> {
  const out: Ev[] = [];
  for (let page = 0; page < 6; page++) {
    const r = await fetch(`https://api.beta.ons.gov.uk/v1/search/releases?limit=100&offset=${page * 100}&release-type=type-upcoming&fromDate=${from}&toDate=${to}`, { headers: UA });
    const j: any = await r.json();
    for (const x of j.releases ?? []) {
      const t = x.description?.title ?? "";
      const hit = ONS.find(([re]) => re.test(t));
      if (!hit || x.description?.cancelled || /time series/i.test(t)) continue;
      const at = new Date(x.description.release_date);
      const per = t.split(":").slice(1).join(":").trim().replace(/^([A-Z][a-z]+) (\d{4})$/, (_: string, m: string, y: string) => `${m.slice(0, 3)} ${y}`);
      const date = nyDate(at.toISOString());
      if (date < from || date > to) continue;
      out.push({ date, utc: at.toISOString().replace(/\.\d{3}Z$/, "+00:00"), type: "macro", region: "UK", imp: hit[2], title: `${hit[1]}${per ? `, ${per}` : ""}`, href: `https://www.ons.gov.uk${x.uri}`, src: "Office for National Statistics" });
    }
    if ((j.releases ?? []).length < 100) break;
  }
  return out;
}

// ---------------- S&P Global PMIs (its release calendar, times in UTC) ----------------
const SPG: [RegExp, string, string, Ev["imp"]][] = [
  [/^S&P Global Flash US PMI$/, "S&P Global flash US PMIs", "US", "High"],
  [/^S&P Global Flash Eurozone PMI$/, "S&P Global flash euro area PMIs", "Euro area", "High"],
  [/^S&P Global Flash UK PMI$/, "S&P Global flash UK PMIs", "UK", "High"],
  [/^S&P Global Flash Japan PMI$/, "S&P Global flash Japan PMIs", "Japan", "Medium"],
  [/^S&P Global US Manufacturing PMI$/, "S&P Global US manufacturing PMI, final", "US", "Medium"],
  [/^S&P Global US Services PMI$/, "S&P Global US services PMI, final", "US", "Medium"],
  [/^(?:S&P Global|HCOB) Eurozone Manufacturing PMI$/, "Euro area manufacturing PMI, final", "Euro area", "Medium"],
  [/^(?:S&P Global|HCOB) Eurozone (?:Services|Composite) PMI$/, "Euro area services PMI, final", "Euro area", "Medium"],
  [/^RatingDog China General Manufacturing PMI$/, "RatingDog China manufacturing PMI", "China", "Medium"],
  [/^RatingDog China General Services PMI$/, "RatingDog China services PMI", "China", "Medium"],
];
export async function spglobal(from: string, to: string): Promise<Ev[]> {
  const h = await (await fetch("https://www.pmi.spglobal.com/Public/Release/ReleaseDates", { headers: UA })).text();
  const out: Ev[] = [];
  let year = 0, day = "";
  for (const m of h.matchAll(/<div class="listHeading">\s*<span>(\d{4})<\/span>|<div class="listSubHeading">\s*<span>([A-Z][a-z]+) (\d{1,2})<\/span>|<span class="releaseDate calendarDate">(\d{2}):(\d{2})&nbsp;UTC<\/span><span class="releaseTitle">([^<]*)<\/span>/g)) {
    if (m[1]) { year = +m[1]; continue; }
    if (m[2]) { day = `${year}-${String(MONTH.indexOf(m[2]) + 1).padStart(2, "0")}-${m[3].padStart(2, "0")}`; continue; }
    const name = m[6].replace(/&amp;/g, "&").trim();
    const hit = SPG.find(([re]) => re.test(name));
    if (!hit || !day) continue;
    const utc = `${day}T${m[4]}:${m[5]}:00+00:00`;
    const date = nyDate(utc);
    if (date < from || date > to) continue;
    out.push({ date, utc, type: "macro", region: hit[2], imp: hit[3], title: hit[1], href: "https://www.pmi.spglobal.com/Public/Release/ReleaseDates", src: "S&P Global PMI" });
  }
  if (!year) throw new Error("S&P Global calendar: no dates found");
  return out;
}

// ---------------- National Bureau of Statistics of China (its yearly release calendar) ----------------
const NBS: [RegExp, (rel: string) => string, Ev["imp"]][] = [
  [/^Monthly Report on Purchasing Managers/i, (d) => `Official PMIs, ${+d.slice(8) >= 25 ? prevMonth(d, 0) : prevMonth(d)}`, "High"],
  [/^Monthly Report on Consumer Price Index/i, (d) => `Consumer and producer prices (CPI, PPI), ${prevMonth(d)}`, "High"],
  [/^National Economic Performance/i, (d) => ([0, 3, 6, 9].includes(new Date(d).getUTCMonth()) ? `GDP and activity data: industrial production, retail sales, investment, ${prevMonth(d)}` : `Activity data: industrial production, retail sales, investment, ${prevMonth(d)}`), "High"],
];
export async function nbs(from: string, to: string): Promise<Ev[]> {
  const base = "https://www.stats.gov.cn/english/PressRelease/ReleaseCalendar/";
  const index = await (await fetch(base, { headers: UA })).text();
  const out: Ev[] = [];
  let found = 0;
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const link = index.match(new RegExp(`href="\\./([^"]+)"[^>]*>[^<]*Calendar of NBS in ${y}<`))?.[1];
    if (!link) continue; // the next year's calendar comes out in late December
    const href = base + link;
    const page = await (await fetch(href, { headers: UA })).text();
    found++;
    const rows = page.split(/<tr[\s>]/);
    for (let i = 0; i < rows.length; i++) {
      const cells = rows[i].split(/<td[\s>]/).slice(1).map((c) => c.replace(/^[^>]*>/, "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim());
      if (cells.length < 14) continue;
      const hit = NBS.find(([re]) => re.test(cells[1]));
      if (!hit) continue;
      const time = (rows[i + 1] ?? "").replace(/<[^>]*>/g, " ").match(/\b(\d{1,2}):(\d{2})\b/);
      const hm = time ? `${time[1].padStart(2, "0")}:${time[2]}` : "09:30";
      cells.slice(2, 14).forEach((c, mi) => {
        for (const d of c.matchAll(/\b(\d{1,2})\/(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/g)) {
          const day = iso(Date.UTC(y, mi, +d[1]));
          const utc = zoned(day, hm, "Asia/Shanghai");
          const date = nyDate(utc);
          if (date < from || date > to) continue;
          out.push({ date, utc, type: "macro", region: "China", imp: hit[2], title: hit[1](day), href, src: "National Bureau of Statistics of China" });
        }
      });
    }
  }
  if (!found) throw new Error("NBS: no release calendar for these years");
  return out;
}

// ---------------- ECB: Executive Board speeches (its weekly schedule) ----------------
export async function ecbSpeeches(from: string, to: string): Promise<Ev[]> {
  const href = "https://www.ecb.europa.eu/press/calendars/weekly/html/index.en.html";
  const h = await (await fetch(href, { headers: UA })).text();
  const out: Ev[] = [];
  let seen = 0;
  for (const m of h.matchAll(/<dt>\s*[A-Za-z]+,\s+(\d{1,2}) ([A-Z][a-z]+) (\d{4})\s*<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) {
    seen++;
    const who = m[4].match(/<strong>Board member:<\/strong>\s*([^<]+)/)?.[1].trim();
    if (!who) continue;
    const ev = m[4].match(/<strong>Event:<\/strong>([\s\S]*?)<br>/)?.[1].replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim() ?? "";
    const day = `${m[3]}-${String(MONTH.indexOf(m[2]) + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    const tm = m[4].match(/<strong>Time:<\/strong>\s*(\d{1,2}):(\d{2})\s*CES?T/);
    const utc = tm ? zoned(day, `${tm[1].padStart(2, "0")}:${tm[2]}`, "Europe/Berlin") : undefined;
    const date = utc ? nyDate(utc) : day;
    if (date < from || date > to) continue;
    const surname = who.split(" ").pop()!;
    const president = surname === "Lagarde";
    const role = president ? "ECB President" : "ECB Executive Board member";
    const title = /European Parliament|ECON|hearing/i.test(ev) ? `${role} ${surname} at the European Parliament` : `${/interview/i.test(ev) ? "Interview with" : /panel|discussion/i.test(ev) && !/speech|keynote|remarks/i.test(ev) ? "Panel with" : "Speech by"} ${role} ${surname}`;
    out.push({ date, utc, when: utc ? undefined : "All day", type: "macro", region: "Euro area", imp: president ? "Medium" : "Low", title, href, src: "European Central Bank, speeches" });
  }
  if (!seen) throw new Error("ECB weekly schedule: no entries found");
  return out;
}

// ---------------- rules: market structure and fixed-day releases ----------------
const nth = (y: number, m: number, dow: number, n: number) => { const first = new Date(Date.UTC(y, m, 1)); const d = 1 + ((dow - first.getUTCDay() + 7) % 7) + 7 * (n - 1); return iso(Date.UTC(y, m, d)); };
const lastDow = (y: number, m: number, dow: number) => { const last = new Date(Date.UTC(y, m + 1, 0)); return iso(Date.UTC(y, m, last.getUTCDate() - ((last.getUTCDay() - dow + 7) % 7))); };
function easter(y: number) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return iso(Date.UTC(y, mo - 1, da)); }
const observed = (d: string) => { const w = new Date(d).getUTCDay(); return w === 6 ? iso(Date.parse(d) - DAY) : w === 0 ? iso(Date.parse(d) + DAY) : d; };

/** NYSE full holidays and 1:00 pm early closes (NYSE rules). */
export function nyseDays(y: number) {
  const hol: [string, string][] = [
    [observed(`${y}-01-01`), "New Year's Day"], [nth(y, 0, 1, 3), "Martin Luther King Jr. Day"], [nth(y, 1, 1, 3), "Washington's Birthday"],
    [iso(Date.parse(easter(y)) - 2 * DAY), "Good Friday"], [lastDow(y, 4, 1), "Memorial Day"], [observed(`${y}-06-19`), "Juneteenth"],
    [observed(`${y}-07-04`), "Independence Day"], [nth(y, 8, 1, 1), "Labor Day"], [nth(y, 10, 4, 4), "Thanksgiving Day"], [observed(`${y}-12-25`), "Christmas Day"],
  ];
  const early: [string, string][] = [[iso(Date.parse(nth(y, 10, 4, 4)) + DAY), "the day after Thanksgiving"]];
  const xmasEve = `${y}-12-24`; if (![0, 6].includes(new Date(xmasEve).getUTCDay())) early.push([xmasEve, "Christmas Eve"]);
  const jul3 = `${y}-07-03`; if (![0, 5, 6].includes(new Date(jul3).getUTCDay())) early.push([jul3, "the day before Independence Day"]);
  return { hol, early };
}

export function rules(from: string, to: string): Ev[] {
  const out: Ev[] = [];
  const y0 = +from.slice(0, 4), y1 = +to.slice(0, 4);
  const inR = (d: string) => d >= from && d <= to;
  for (let y = y0; y <= y1; y++) {
    const { hol, early } = nyseDays(y);
    for (const [d, n] of hol) if (inR(d)) out.push({ date: d, when: "All day", type: "market", region: "US", imp: "High", title: `NYSE closed, holiday (${n})`, href: "https://www.nyse.com/markets/hours-calendars", src: "NYSE" });
    for (const [d] of early) if (inR(d)) out.push({ date: d, utc: zoned(d, "13:00", "America/New_York"), type: "market", region: "US", imp: "Medium", title: "NYSE closes early, 1:00 pm", href: "https://www.nyse.com/markets/hours-calendars", src: "NYSE" });
    const closed = new Set(hol.map(([d]) => d));
    for (let m = 0; m < 12; m++) {
      let opex = nth(y, m, 5, 3);
      if (closed.has(opex)) opex = iso(Date.parse(opex) - DAY);
      const quarter = m % 3 === 2;
      if (inR(opex)) {
        out.push({ date: opex, when: "All day", type: "market", region: "US", imp: quarter ? "High" : "Medium", title: quarter ? "Quarterly options and futures expiry (quad witching)" : "Monthly options expiry", href: "https://www.cboe.com/about/hours/us-options/", src: "Cboe, expiration calendar" });
        if (quarter) out.push({ date: opex, when: "All day", type: "market", region: "US", imp: "Medium", title: "S&P 500 quarterly rebalance, effective after the close", href: "https://www.spglobal.com/spdji/en/indices/equity/sp-500/", src: "S&P Dow Jones Indices" });
      }
      // The Conference Board's consumer confidence: the last Tuesday of the month, 10:00 am
      const cb = lastDow(y, m, 2);
      if (inR(cb) && !closed.has(cb)) out.push({ date: cb, utc: zoned(cb, "10:00", "America/New_York"), type: "macro", region: "US", imp: "Medium", title: `Consumer confidence (Conference Board), ${MON[m]} ${y}`, href: "https://www.conference-board.org/topics/consumer-confidence", src: "The Conference Board" });
      // ISM: manufacturing on the first business day of the month, services on the third, 10:00 am
      const biz: string[] = [];
      for (let d = 1; biz.length < 3; d++) { const x = iso(Date.UTC(y, m, d)); if (![0, 6].includes(new Date(x).getUTCDay()) && !closed.has(x)) biz.push(x); }
      const ismHref = "https://www.ismworld.org/supply-management-news-and-reports/reports/ism-report-on-business/";
      const pm = MON[(m + 11) % 12] + " " + (m === 0 ? y - 1 : y);
      if (inR(biz[0])) out.push({ date: biz[0], utc: zoned(biz[0], "10:00", "America/New_York"), type: "macro", region: "US", imp: "High", title: `ISM manufacturing PMI, ${pm}`, href: ismHref, src: "ISM" });
      if (inR(biz[2])) out.push({ date: biz[2], utc: zoned(biz[2], "10:00", "America/New_York"), type: "macro", region: "US", imp: "High", title: `ISM services PMI, ${pm}`, href: ismHref, src: "ISM" });
      // People's Bank of China loan prime rates: the 20th (next working day if a weekend), 9:00 am Beijing
      let lpr = iso(Date.UTC(y, m, 20));
      while ([0, 6].includes(new Date(lpr).getUTCDay())) lpr = iso(Date.parse(lpr) + DAY);
      const lu = zoned(lpr, "09:00", "Asia/Shanghai");
      if (inR(nyDate(lu))) out.push({ date: nyDate(lu), utc: lu, type: "macro", region: "China", imp: "Medium", title: "Loan prime rates", href: "https://www.pbc.gov.cn/en/3688229/3688353/3688356/index.html", src: "People's Bank of China" });
    }
  }
  return out;
}

// ---------------- earnings: Yahoo Finance, for the companies on the site ----------------
const SUFFIX: [RegExp, string, Ev["er"]][] = [
  [/\.L$/, "UK", "europe"], [/\.SW$/, "Switzerland", "europe"], [/\.CO$/, "Denmark", "europe"], [/\.ST$/, "Sweden", "europe"], [/\.OL$/, "Norway", "europe"],
  [/\.WA$/, "Poland", "europe"], [/\.(PA|DE|AS|MI|MC|BR|HE|LS|VI|IR|F)$/, "Euro area", "europe"], [/\.T$/, "Japan", "asia"], [/\.(TW|TWO)$/, "Taiwan", "asia"],
  [/\.(KS|KQ)$/, "South Korea", "asia"], [/\.HK$/, "Hong Kong", "asia"], [/\.(SS|SZ)$/, "China", "asia"], [/\.(NS|BO)$/, "India", "asia"],
];
export function companyUniverse() {
  const dir = join(ROOT, "companies");
  const out: { t: string; n: string; region: string; er: Ev["er"] }[] = [];
  for (const slug of readdirSync(dir)) {
    const f = join(dir, slug, "index.html");
    if (!existsSync(f)) continue;
    const m = readFileSync(f, "utf8").match(/id="co-data">\{"t":"([^"]+)","name":"((?:[^"\\]|\\.)*)"/);
    if (!m) continue;
    const s = SUFFIX.find(([re]) => re.test(m[1]));
    if (!s && /\.[A-Z]+$/.test(m[1])) continue;
    out.push({ t: m[1], n: JSON.parse(`"${m[2]}"`), region: s?.[1] ?? "US", er: s?.[2] ?? "us" });
  }
  return out;
}

export async function earnings(from: string, to: string, quoteSummary: (s: string, m: string[]) => Promise<any>): Promise<Ev[]> {
  const out: Ev[] = [];
  let fail = 0;
  const all = companyUniverse(), queue = [...all];
  // six lookups at a time
  await Promise.all(Array.from({ length: 6 }, async () => { for (let c = queue.shift(); c; c = queue.shift()) await one(c); }));
  if (fail > all.length / 2) throw new Error(`Yahoo refused ${fail} of ${all.length} earnings lookups`);
  return out;
  async function one(c: (typeof all)[number]) {
    try {
      const q = await quoteSummary(c.t, ["calendarEvents", "price"]);
      const p = q?.price ?? {};
      const e = q?.calendarEvents?.earnings;
      const ts: number | undefined = e?.earningsDate?.[0]?.raw;
      if (!ts) return;
      const at = new Date(ts * 1000);
      // the market's own date; the time only when Yahoo gives one that is not midnight
      const tz = c.er === "us" ? "America/New_York" : c.er === "europe" ? "Europe/London" : "Asia/Tokyo";
      const local = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(at);
      const date = local.slice(0, 10), hour = +local.slice(12, 14);
      if (date < from || date > to) return;
      const hasTime = !(at.getUTCHours() === 0 && at.getUTCMinutes() === 0) && c.er === "us";
      const when = hasTime ? (hour < 9 ? "Before open" : hour >= 16 ? "After close" : undefined) : undefined;
      const est = e.earningsAverage?.raw;
      const cur = p.currency && p.currency !== "USD" ? ` ${p.currency}` : "";
      // High for the largest US companies (over $300bn), as on the pages before
      const imp = c.er === "us" && (p.marketCap?.raw ?? 0) >= 3e11 ? "High" : "Medium";
      out.push({ date, when: when ?? "Time not given", type: "earnings", region: c.region, er: c.er, imp, title: `${p.longName || p.shortName || c.n}, ${c.t}`, src: "Yahoo Finance", tags: [e.isEarningsDateEstimate ? "Estimated date" : "Confirmed date", ...(c.er === "us" ? ["Quarterly results"] : [])], prior: est != null ? `Est. EPS ${est < 0 ? "−" : ""}${Math.abs(+est).toFixed(2)}${cur}` : "", priorLabel: "Estimate", href: `https://finance.yahoo.com/quote/${c.t}/` });
    } catch {
      fail++;
    }
  }
}
