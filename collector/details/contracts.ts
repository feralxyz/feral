// Large US government contract actions ($10m and up) in the last 45 days, from USAspending.gov
// (no key), for the Insiders page: { d date, v dollars, r recipient, t ticker, c company,
// a agency, w what }. A recipient gets a ticker when its name matches a company in SEC's ticker
// list, or when an earlier list had matched it.

import { contactHeaders, getJson } from "../lib";

const API = "https://api.usaspending.gov/api/v2/search/spending_by_transaction/";
const MIN = 10_000_000;
const DAYS = 45;

interface Act {
  d: string;
  v: number;
  r: string;
  t: string | null;
  c: string | null;
  a: string;
  w: string;
}

const SUFFIX = /\b(incorporated|inc|corporation|corp|company|co|llc|l\.l\.c|ltd|limited|plc|lp|l\.p|holdings?|group|the|services|technologies|technology|international|n\.?v|s\.?a|ag|se)\b/g;
const core = (name: string) =>
  name.toLowerCase().replace(/&/g, " and ").replace(/[.,'"()]/g, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

let secCache: Map<string, { t: string; c: string }> | null = null;
async function secTickers() {
  if (secCache) return secCache;
  const raw = await getJson<Record<string, { ticker: string; title: string }>>("https://www.sec.gov/files/company_tickers.json", {
    headers: contactHeaders(),
  });
  secCache = new Map();
  for (const { ticker, title } of Object.values(raw)) {
    const k = core(title);
    if (k.length >= 3 && !secCache.has(k)) secCache.set(k, { t: ticker, c: titleCase(core(title)) });
  }
  return secCache;
}

const agency = (name: string) => name.replace(/^Department of /, "").replace(/^General Services Administration$/, "GSA").replace(/^National Aeronautics and Space Administration$/, "NASA");

export async function contracts(prev: Act[]): Promise<Act[]> {
  const known = new Map(prev.filter((a) => a.t).map((a) => [a.r.toLowerCase(), { t: a.t!, c: a.c! }]));
  const sec = await secTickers();
  const end = new Date().toISOString().slice(0, 10);
  const start = new Date(Date.now() - DAYS * 864e5).toISOString().slice(0, 10);
  const out: Act[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await getJson<{ results?: Record<string, any>[]; page_metadata?: { hasNext?: boolean } }>(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filters: { time_period: [{ start_date: start, end_date: end }], award_type_codes: ["A", "B", "C", "D"] },
        fields: ["Award ID", "Recipient Name", "Action Date", "Transaction Amount", "Awarding Agency", "Transaction Description"],
        sort: "Transaction Amount",
        order: "desc",
        limit: 100,
        page,
      }),
    });
    const rows = r.results ?? [];
    let below = false;
    for (const x of rows) {
      const v = Math.round(Number(x["Transaction Amount"]));
      if (!(v >= MIN)) {
        below = true;
        break;
      }
      const name = String(x["Recipient Name"] ?? "");
      const match = known.get(name.toLowerCase()) ?? sec.get(core(name)) ?? null;
      const what = titleCase(String(x["Transaction Description"] ?? "")).replace(/\s+/g, " ").trim();
      out.push({
        d: String(x["Action Date"] ?? "").slice(0, 10),
        v,
        r: titleCase(name),
        t: match?.t ?? null,
        c: match?.c ?? null,
        a: agency(String(x["Awarding Agency"] ?? "")),
        w: what.length > 150 ? `${what.slice(0, 149)}…` : what,
      });
    }
    if (below || !rows.length || !r.page_metadata?.hasNext) break;
  }
  if (out.length < 20) throw new Error(`USAspending: only ${out.length} contract actions`);
  return out.sort((a, b) => b.d.localeCompare(a.d) || b.v - a.v);
}

