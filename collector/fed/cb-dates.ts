// Policy-decision dates of the ECB, the Bank of England and the Bank of Japan, read from each bank's own
// published calendar, and the Fed's from its FOMC calendar. Keeps collector/fed/cb-meta.json "meetings"
// current, which the central-banks page and the calendar read:
//   bun collector/fed/cb-dates.ts           prints what the banks publish
//   bun collector/fed/cb-dates.ts --write   also updates cb-meta.json (run daily by calendar.yml)
// A bank whose page cannot be read keeps its dates as they were.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fomcCalendar } from "./fed-rates";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const text = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");

async function page(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}
const sorted = (xs: string[]) => [...new Set(xs)].sort();

/** ECB: the Governing Council's monetary policy meetings; the decision is on the day with the press conference. */
export async function ecbDates() {
  const t = text(await page("https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html"));
  const out: string[] = [];
  for (const m of t.matchAll(/(\d{2})\/(\d{2})\/(\d{4}) Governing Council of the ECB: monetary policy meeting[^/]*?followed by press conference/g)) out.push(ymd(+m[3], +m[2], +m[1]));
  if (out.length < 4) throw new Error("ECB calendar: meetings not found");
  return sorted(out);
}

/** Bank of England: "2027 confirmed dates Thursday 4 February ... ". */
export async function boeDates() {
  const t = text(await page("https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates"));
  const out: string[] = [];
  for (const sec of t.matchAll(/(\d{4}) (?:confirmed|provisional) dates(.*?)(?=\d{4} (?:confirmed|provisional) dates|Monetary Policy Committee Reports|$)/g)) {
    const y = +sec[1];
    for (const d of sec[2].matchAll(/(?:Monday|Tuesday|Wednesday|Thursday|Friday) (\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December)\b/g)) out.push(ymd(y, mon(d[2]), +d[1]));
  }
  if (out.length < 4) throw new Error("BoE calendar: dates not found");
  return sorted(out);
}

/** Bank of Japan: one table a year; the first cell of a row is the meeting ("Jan. 21 (Thurs.), 22 (Fri.)"), decided on its last day. */
export async function bojDates() {
  const h = await page("https://www.boj.or.jp/en/mopo/mpmsche_minu/index.htm");
  const out: string[] = [];
  for (const sec of h.matchAll(/<h2 id="p(\d{4})">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/g)) {
    const y = +sec[1];
    for (const row of sec[2].matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>/g)) {
      const cell = text(row[1]);
      let m = 0, d = 0;
      for (const tok of cell.matchAll(/(?:([A-Z][a-z]{2,4})\.?\s+)?(\d{1,2})\s*\(/g)) {
        if (tok[1]) m = mon(tok[1]);
        d = +tok[2];
      }
      if (m && d) out.push(ymd(y, m, d));
    }
  }
  if (out.length < 4) throw new Error("BoJ calendar: meetings not found");
  return sorted(out);
}

export async function fedDates() {
  return sorted((await fomcCalendar()).map((m) => m.end));
}

if (import.meta.main) {
  const file = join(import.meta.dir, "cb-meta.json");
  const meta = JSON.parse(readFileSync(file, "utf8"));
  const today = new Date().toISOString().slice(0, 10);
  let ok = 0;
  for (const [k, f] of [["Fed", fedDates], ["ECB", ecbDates], ["BoE", boeDates], ["BoJ", bojDates]] as const) {
    try {
      const all = await f();
      meta.meetings[k] = all.filter((d) => d >= today);
      console.log(`${k}: ${meta.meetings[k].join(" ")}`);
      ok++;
    } catch (e) {
      console.warn(`${k}: kept (${(e as Error).message})`);
    }
  }
  if (process.argv.includes("--write")) writeFileSync(file, JSON.stringify(meta, null, 1) + "\n");
  if (!ok) process.exit(1);
}
