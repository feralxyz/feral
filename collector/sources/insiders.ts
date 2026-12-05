// Insiders: what company officers, directors and 10% owners bought and sold of their own stock,
// from SEC EDGAR Form 4 filings. No key; SEC asks for a contact in the User-Agent
// (COLLECTOR_CONTACT in .env) and at most 10 requests a second.
//
// Each day's filings are listed in EDGAR's daily form index; every Form 4 is then read once.
// Only open-market trades count: code P (purchase) and S (sale), non-derivative shares x price.
// Finished days are saved in collector/data/insiders-days/<date>.json and never read again,
// so the first run backfills ~45 days (about half an hour) and later runs read only new days.

import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { contactHeaders, DATA_DIR, round, type Source } from "../lib";

const DAYS_DIR = join(DATA_DIR, "insiders-days");
const WINDOW = 45; // calendar days in the big figure
const CHART_DAYS = 30; // filing days in the sparkline
const REREAD_MS = 6 * 3600_000; // how often a recent (still filling) day is read again
const SPACING_MS = 125; // 8 requests a second, under SEC's 10
const WORKERS = 6;
// Above these a single trade is a typo in the filing (e.g. a $3.2bn "purchase" in a small cap).
// Open-market insider buys over $1bn essentially never happen; founder sales of several $bn do.
const MAX_BUY = 1e9;
const MAX_SELL = 5e9;

interface Trade {
  issuer: string;
  symbol: string;
  owner: string;
  code: "P" | "S";
  usd: number;
}
/** One trade as the Insiders page lists it. */
export interface PageTrade {
  t: string; // ticker
  c: string; // company
  d: string; // trade date
  k: "P" | "S";
  sh: number;
  px: number;
  v: number; // dollars
  roles: string[];
  o: string[]; // owners' SEC CIKs
}
/** Day files from before this version lack the page's trade list and are read again. */
const DAY_VERSION = 2;
export interface Day {
  v?: number;
  date: string;
  filings: number;
  read: number;
  buys: number;
  sells: number;
  net: number;
  topBuys: Trade[];
  topSells: Trade[];
  trades?: PageTrade[];
}

let nextSlot = 0;
async function secText(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = Math.max(0, nextSlot - Date.now());
    nextSlot = Math.max(nextSlot, Date.now()) + SPACING_MS;
    if (wait) await Bun.sleep(wait);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "feral-local-collector/0.1", ...contactHeaders(), "Accept-Encoding": "gzip, deflate" },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) return null;
      if (res.status === 403) {
        // A file that does not exist (e.g. a holiday's index) comes back as an S3 "AccessDenied" XML;
        // a real rate-limit refusal is an HTML page.
        const body = await res.text();
        if (body.includes("<Code>AccessDenied</Code>")) return null;
        await Bun.sleep(10_000 * (attempt + 1));
        continue;
      }
      if (res.status === 429) {
        await Bun.sleep(10_000 * (attempt + 1)); // SEC asks clients that go too fast to back off
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return await res.text();
    } catch (err) {
      if (attempt === 3) throw new Error(`SEC: ${(err as Error).message} for ${url}`);
      await Bun.sleep(2000 * (attempt + 1));
    }
  }
  throw new Error(`SEC: still refused after retries: ${url}`);
}

/** Text of <name>, or of the <value> inside it (a <footnoteId/> may follow the value). */
const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}>\\s*(?:<value>\\s*([^<]*?)\\s*</value>|([^<]*?)\\s*</${name}>)`));
  return (m?.[1] ?? m?.[2] ?? "").trim();
};

function roles(doc: string): string[] {
  const out = new Set<string>();
  for (const rel of doc.match(/<reportingOwnerRelationship>[\s\S]*?<\/reportingOwnerRelationship>/g) ?? []) {
    const yes = (n: string) => /^(1|true)$/i.test(tag(rel, n));
    if (yes("isDirector")) out.add("Director");
    if (yes("isOfficer")) out.add(tag(rel, "officerTitle") || "Officer");
    if (yes("isTenPercentOwner")) out.add("10% owner");
    if (yes("isOther")) out.add(tag(rel, "otherText") || "Other");
  }
  return [...out];
}

function trades(txt: string): { sums: Trade[]; page: PageTrade[] } {
  const doc = txt.match(/<ownershipDocument>[\s\S]*?<\/ownershipDocument>/)?.[0];
  if (!doc || tag(doc, "documentType") !== "4") return { sums: [], page: [] };
  const issuer = tag(doc, "issuerName");
  const symbol = tag(doc, "issuerTradingSymbol").toUpperCase();
  const owner = tag(doc, "rptOwnerName");
  const owners = [...doc.matchAll(/<rptOwnerCik>\s*([^<]*?)\s*<\/rptOwnerCik>/g)].map((m) => m[1]);
  const who = roles(doc);
  const sums: Trade[] = [];
  const page: PageTrade[] = [];
  for (const t of doc.match(/<nonDerivativeTransaction>[\s\S]*?<\/nonDerivativeTransaction>/g) ?? []) {
    const code = tag(t, "transactionCode");
    if (code !== "P" && code !== "S") continue;
    const sh = Number(tag(t, "transactionShares")), px = Number(tag(t, "transactionPricePerShare"));
    const usd = sh * px;
    if (!Number.isFinite(usd) || usd <= 0 || usd > (code === "P" ? MAX_BUY : MAX_SELL)) continue;
    sums.push({ issuer, symbol, owner, code, usd: Math.round(usd) });
    page.push({ t: symbol, c: issuer, d: tag(t, "transactionDate").slice(0, 10), k: code, sh: round(sh, 4), px: round(px, 4), v: Math.round(usd), roles: who, o: owners });
  }
  return { sums, page };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const dayFile = (date: string) => join(DAYS_DIR, `${date}.json`);

/** Reads one filing day, or returns null if EDGAR has no index for it (weekend, holiday, not yet out). */
async function readDay(date: string): Promise<Day | null> {
  const [y, m] = date.split("-").map(Number);
  const idx = await secText(
    `https://www.sec.gov/Archives/edgar/daily-index/${y}/QTR${Math.ceil(m / 3)}/form.${date.replaceAll("-", "")}.idx`,
  );
  if (idx == null) return null;

  // A filing is listed once per party (issuer and each owner): keep one path per accession number.
  const paths = new Map<string, string>();
  for (const line of idx.split("\n")) {
    if (!/^4\s{2,}/.test(line)) continue;
    const path = line.trim().split(/\s+/).pop() ?? "";
    const acc = path.split("/").pop() ?? "";
    if (path.endsWith(".txt") && !paths.has(acc)) paths.set(acc, path);
  }

  const queue = [...paths.values()];
  const all: Trade[] = [];
  const page: PageTrade[] = [];
  let read = 0;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const txt = await secText(`https://www.sec.gov/Archives/${p}`).catch(() => null);
        if (txt == null) continue;
        read++;
        const t = trades(txt);
        all.push(...t.sums);
        page.push(...t.page);
      }
    }),
  );
  if (read < paths.size * 0.95) throw new Error(`SEC ${date}: read only ${read} of ${paths.size} filings`);

  const buys = all.filter((t) => t.code === "P");
  const sells = all.filter((t) => t.code === "S");
  const total = (ts: Trade[]) => ts.reduce((s, t) => s + t.usd, 0);
  const top = (ts: Trade[]) => [...ts].sort((a, b) => b.usd - a.usd).slice(0, 10);
  return {
    v: DAY_VERSION,
    date,
    filings: paths.size,
    read,
    buys: total(buys),
    sells: total(sells),
    net: total(buys) - total(sells),
    topBuys: top(buys),
    topSells: top(sells),
    trades: page.sort((a, b) => b.v - a.v),
  };
}

/** A saved day that is current (holidays count); older-format days are read again. */
function savedDayOk(date: string): boolean {
  if (!existsSync(dayFile(date))) return false;
  const d = JSON.parse(readFileSync(dayFile(date), "utf8"));
  return d.holiday || d.v === DAY_VERSION;
}

/** The saved filing days within the last `days` calendar days, oldest first (pending ones included). */
export function savedDays(days = WINDOW): Day[] {
  const out: Day[] = [];
  for (let i = days; i >= 1; i--) {
    const date = iso(new Date(Date.now() - i * 864e5));
    for (const f of [dayFile(date), join(DAYS_DIR, `_pending-${date}.json`)]) {
      if (!existsSync(f)) continue;
      const d = JSON.parse(readFileSync(f, "utf8"));
      if (!d.holiday) out.push(d);
      break;
    }
  }
  return out;
}

const usd = (n: number) => {
  const a = Math.abs(n);
  return a >= 1e9 ? `$${round(a / 1e9, 1)}bn` : a >= 1e6 ? `$${Math.round(a / 1e6)}m` : `$${Math.round(a / 1e3)}k`;
};

export const insiders: Source = {
  name: "insiders",
  async collect() {
    mkdirSync(DAYS_DIR, { recursive: true });
    const today = iso(new Date());
    const dates: string[] = [];
    for (let i = WINDOW; i >= 1; i--) dates.push(iso(new Date(Date.now() - i * 864e5)));

    // Weekends never have filings; weekdays without an index (holidays) are marked so they are skipped.
    for (const date of dates) {
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (dow === 0 || dow === 6 || savedDayOk(date)) continue;
      // A recent day still filling up is read again at most every 6 hours, not on every run.
      const pending = join(DAYS_DIR, `_pending-${date}.json`);
      if (existsSync(pending) && Date.now() - statSync(pending).mtimeMs < REREAD_MS) continue;
      const t0 = performance.now();
      const day = await readDay(date);
      // An index from the last two days may still be filling up: do not save it as final.
      const recent = Date.now() - new Date(`${date}T00:00:00Z`).getTime() < 2 * 864e5;
      if (day == null) {
        if (!recent) writeFileSync(dayFile(date), JSON.stringify({ date, holiday: true }));
        continue;
      }
      if (!recent) {
        writeFileSync(dayFile(date), JSON.stringify(day));
        rmSync(join(DAYS_DIR, `_pending-${date}.json`), { force: true });
      } else writeFileSync(join(DAYS_DIR, `_pending-${date}.json`), JSON.stringify(day));
      console.log(
        `  insiders: ${date} ${day.read} filings, bought ${usd(day.buys)}, sold ${usd(day.sells)} (${Math.round((performance.now() - t0) / 1000)} s)`,
      );
    }

    const days = savedDays();
    if (days.length < 20) throw new Error(`SEC: only ${days.length} filing days read so far`);

    const net = days.reduce((s, d) => s + d.net, 0);
    const chart = days.slice(-CHART_DAYS);
    const flat = (k: "topBuys" | "topSells") =>
      days
        .flatMap((d) => d[k].map((t) => ({ ...t, date: d.date })))
        .sort((a, b) => b.usd - a.usd)
        .slice(0, 20);

    return {
      asof: days[days.length - 1].date,
      tile: {
        value: usd(net),
        caption: `${net < 0 ? "sold" : "bought"} net, ${WINDOW} days`,
        title: `Insiders' net flow a day, ${chart.length} days`,
        chart: ["pm", chart.map((d) => d.net)],
      },
      detail: {
        note: "SEC Form 4, open-market purchases (P) and sales (S) of shares, by filing date",
        windowDays: WINDOW,
        bought: days.reduce((s, d) => s + d.buys, 0),
        sold: days.reduce((s, d) => s + d.sells, 0),
        net,
        today,
        days: days.map(({ topBuys, topSells, trades, ...d }) => d),
        topBuys: flat("topBuys"),
        topSells: flat("topSells"),
      },
    };
  },
};
