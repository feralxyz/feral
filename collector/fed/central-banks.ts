// central-banks: the four big banks' policy rates and next meetings, and every bank the BIS follows.
//   Fed: FRED (DFEDTARU, DFEDTARL). ECB: ECB Data Portal deposit facility rate (FRED ECBDFR if the
//   portal does not answer). BoE: Bank of England database (IUDBEDR; the BIS if it does not answer).
//   BoJ and the rest: BIS central bank policy rates (WS_CBPOL), daily.
//   Next meetings: the Fed's from its calendar page; the ECB's, BoE's and BoJ's from the dates in
//   cb-meta.json (each bank's published calendar, to be extended when the banks publish the next year).

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, monthName, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { fred } from "../fred";
import meta from "./cb-meta.json";

type Row = [string, number];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A CSV line split on commas outside quotes. */
function csvLine(l: string) {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) {
      if (c === '"' && l[i + 1] === '"') (cur += '"'), i++;
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") out.push(cur), (cur = "");
    else cur += c;
  }
  out.push(cur);
  return out;
}
async function text(url: string) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", Accept: "text/csv" }, signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.text();
}

/** BIS policy rates since 2015: area → [date, rate][]. */
async function bisRates(): Promise<Map<string, Row[]>> {
  const t = await text("https://stats.bis.org/api/v2/data/dataflow/BIS/WS_CBPOL/1.0/D.?startPeriod=2014-12-01&format=csv&attributes=none");
  const lines = t.trim().split(/\r?\n/);
  const h = csvLine(lines[0]);
  const [ai, ti, vi] = ["REF_AREA", "TIME_PERIOD", "OBS_VALUE"].map((c) => h.indexOf(c));
  const out = new Map<string, Row[]>();
  for (const l of lines.slice(1)) {
    const c = csvLine(l);
    if (c[vi] === "" || c[vi] == null) continue;
    const v = Number(c[vi]);
    if (!Number.isFinite(v)) continue;
    if (!out.has(c[ai])) out.set(c[ai], []);
    out.get(c[ai])!.push([c[ti], v]);
  }
  for (const s of out.values()) s.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (out.size < 20) throw new Error(`BIS: only ${out.size} areas`);
  return out;
}

async function ecbRates(): Promise<Row[]> {
  try {
    const t = await text("https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?format=csvdata&startPeriod=2015-01-01");
    const lines = t.trim().split(/\r?\n/);
    const h = csvLine(lines[0]);
    const [ti, vi] = ["TIME_PERIOD", "OBS_VALUE"].map((c) => h.indexOf(c));
    const rows = lines.slice(1).map((l) => csvLine(l)).map((c) => [c[ti], Number(c[vi])] as Row).sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (!rows.length) throw new Error("ECB: no rows");
    return rows;
  } catch (e) {
    console.log(`  ${(e as Error).message}; the ECB rate from FRED`);
    return fred("ECBDFR", { start: "2015-01-01" });
  }
}

async function boeRates(bis: Map<string, Row[]>): Promise<Row[]> {
  try {
    const t = await text("https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=01/Jan/2015&Dateto=now&SeriesCodes=IUDBEDR&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N");
    const rows = t.trim().split(/\r?\n/).slice(1).map((l) => l.split(",")).filter((c) => c.length >= 2 && c[1] !== "").map((c) => {
      const [d, mon, y] = c[0].split(" ");
      return [`${y}-${String(MONTHS.indexOf(mon) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`, Number(c[1])] as Row;
    });
    if (rows.length < 100) throw new Error("BoE: too few rows");
    return rows;
  } catch (e) {
    console.log(`  ${(e as Error).message}; Bank Rate from the BIS`);
    return bis.get("GB")!;
  }
}

/** The days a rate changed: [[first day, level], [day, new level], …] from `from`. */
function steps(s: Row[], from: string): Row[] {
  const out: Row[] = [];
  let prev: number | null = null;
  for (const [d, v] of s) {
    if (d < from) {
      prev = v;
      continue;
    }
    if (!out.length) {
      out.push([from, prev ?? v]);
      if (prev != null && prev !== v) out.push([d, v]);
    } else if (v !== out.at(-1)![1]) out.push([d, v]);
    prev = v;
  }
  return out;
}
/** The last change: its day and size in bp; and how many rises and cuts since `from`. */
function moves(s: Row[], from = "2015-01-01") {
  let last: { d: string; bp: number } | null = null, up = 0, down = 0;
  for (let i = 1; i < s.length; i++) {
    const bp = Math.round((s[i][1] - s[i - 1][1]) * 100);
    if (!bp) continue;
    last = { d: s[i][0], bp };
    if (s[i][0] >= from) bp > 0 ? up++ : down++;
  }
  return { last, up, down };
}

const bpSpan = (bp: number) => `<span class="mv mv--${bp > 0 ? "up" : "down"}">${bp > 0 ? "+" : MINUS}${Math.abs(bp)}</span>`;
const pct = (v: number) => `${v.toFixed(2)}%`;

export async function centralBuild() {
  const t = Date.now();
  const etDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(t)); // YYYY-MM-DD
  const bis = await bisRates();
  const upper = await fred("DFEDTARU", { start: "2015-01-01" });
  const lower = await fred("DFEDTARL", { start: "2015-01-01" });
  const ecb = await ecbRates();
  const boe = await boeRates(bis);
  const boj = bis.get("JP")!;

  // The Fed's next meetings from its own calendar (decision days).
  let fedNext: string[] = (meta.meetings as Record<string, string[]>).Fed;
  try {
    const html = await text("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm");
    const days: string[] = [];
    const years = [...html.matchAll(/(\d{4}) FOMC Meetings/g)];
    years.forEach((y, i) => {
      const part = html.slice(y.index!, years[i + 1]?.index ?? html.length);
      for (const m of part.matchAll(/fomc-meeting__month[^>]*>\s*(?:<[^>]+>)*\s*([A-Za-z/]+)\s*(?:<[^>]+>\s*)*<\/div>\s*<div[^>]*fomc-meeting__date[^>]*>\s*(?:<[^>]+>)*\s*(\d+)-(\d+)/g)) {
        const mons = m[1].split("/");
        const mo = MONTHS.findIndex((x) => mons.at(-1)!.startsWith(x));
        if (mo >= 0) days.push(`${y[1]}-${String(mo + 1).padStart(2, "0")}-${m[3].padStart(2, "0")}`);
      }
    });
    if (days.length > 8) fedNext = days.sort();
  } catch (e) {
    console.log(`  Fed calendar: ${(e as Error).message}`);
  }

  const banks = [
    { key: "fed", name: "Fed", label: "Fed, top of the target range", full: "Federal Reserve, target range. More in Fed &amp; Rates", s: upper, lower, asof: upper.at(-1)![0], next: fedNext },
    { key: "ecb", name: "ECB", label: "ECB, deposit facility rate", full: "European Central Bank, deposit facility rate", s: ecb, asof: iso(t), next: (meta.meetings as Record<string, string[]>).ECB },
    { key: "boe", name: "BoE", label: "BoE, Bank Rate", full: "Bank of England, Bank Rate", s: boe, asof: boe.at(-1)![0], next: (meta.meetings as Record<string, string[]>).BoE },
    { key: "boj", name: "BoJ", label: "BoJ, policy rate", full: "Bank of Japan, policy rate", s: boj, asof: boj.at(-1)![0], next: (meta.meetings as Record<string, string[]>).BoJ },
  ];
  const fedRange = `${lower.at(-1)![1].toFixed(2)} to ${upper.at(-1)![1].toFixed(2)}%`;
  const level = (b: (typeof banks)[number]) => (b.key === "fed" ? fedRange : pct(b.s.at(-1)![1]));

  const bankRows = banks
    .map((b) => {
      const mv = moves(b.s).last;
      const ahead = b.next.filter((d) => d >= etDay).slice(0, 4);
      const n = ahead[0];
      const inDays = n ? Math.round((T(n) - T(etDay)) / DAY) : 0;
      const nameCell = b.key === "fed" ? `<a class="cb-bank" href="../fed-rates/">Fed<svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>` : `<span class="cb-bank">${b.name}</span>`;
      return `<tr data-next="${JSON.stringify(ahead).replace(/,/g, ", ").replace(/"/g, "&quot;")}"><th scope="row">${nameCell}<span class="cb-sub">${b.full}</span></th><td data-l="Policy rate"><span class="cb-fig">${level(b)}</span><span class="cb-sub">As of ${dayName(b.asof)}</span></td><td data-l="Last move"><span class="cb-fig">${mv ? `${bpSpan(mv.bp)} bp` : "None"}</span><span class="cb-sub">${mv ? dayName(mv.d) : ""}</span></td><td data-l="Next meeting"><span class="cb-fig" data-cb-day>${n ? dayName(n) : "Not yet set"}</span><span class="cb-sub" data-cb-in>${n ? (inDays === 0 ? "Today" : inDays === 1 ? "Tomorrow" : `In ${inDays} days`) : ""}</span></td></tr>`;
    })
    .join("");

  // Every bank the BIS follows.
  let bisLast = "";
  const worldRows = (meta.groups as { region: string; label: string; rows: { cb: string; name: string }[] }[])
    .map((g) => {
      const rows = g.rows
        .filter((r) => bis.has(r.cb))
        .map((r) => {
          const s = bis.get(r.cb)!;
          const [asof, v] = s.at(-1)!;
          if (asof > bisLast) bisLast = asof;
          const { last, up, down } = moves(s);
          const lvl = r.cb === "US" ? fedRange : pct(v);
          const note = `${up} rises and ${down} cuts since 2015. As of ${dayName(asof)}.`;
          const mvCell = last ? `${bpSpan(last.bp)} bp<span class="cb-sub">${dayName(last.d)}</span>` : "None since 2015";
          return `<tr id="cb-w-${r.cb.toLowerCase()}" data-cb="${r.cb}" data-region="${g.region}" data-name="${r.name}" data-level="${lvl}" data-note="${note}" data-bp="${last?.bp ?? 0}" data-when="${last?.d ?? ""}" data-month="${last ? monthName(last.d) : ""}"><th scope="row">${r.name}</th><td data-l="Policy rate">${lvl}</td><td data-l="Last move">${mvCell}</td><td data-l="Since 2015">${up} up, ${down} down</td></tr>`;
        })
        .join("");
      return `<tr class="fx-tab__group"><th scope="rowgroup" colspan="4">${g.label}</th></tr>${rows}`;
    })
    .join("");

  const data = {
    from: "2019-01-01",
    banks: banks.map((b) => ({ key: b.key, name: b.name, label: b.label, asof: b.asof, steps: steps(b.s, "2019-01-01"), ...(b.lower ? { lower: steps(b.lower, "2019-01-01") } : {}) })),
  };
  const etp = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const etStamp = `${etp.day} ${MONTHS[Number(etp.month) - 1]} ${etp.year}, ${etp.hour}:${etp.minute} ${etp.dayPeriod.toLowerCase()} ET`;
  const SRC = "Federal Reserve via FRED (DFEDTARU, DFEDTARL); ECB Data Portal (FM.B.U2.EUR.4F.KR.DFR.LEV); Bank of England database (IUDBEDR); BIS central bank policy rates (WS_CBPOL), Japan.";

  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>Federal Reserve, ECB, Bank of England, BIS, FRED</span><span>Updated ${etStamp}</span><span>Refreshed every 6 hours</span></p>` },
    { from: '<th scope="col">Next meeting</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Next meeting</th></tr></thead><tbody>${bankRows}</tbody>` },
    {
      from: 'aria-label="Policy rates since 1 Jan 2019:',
      to: '"',
      html: `aria-label="Policy rates since 1 Jan 2019: Fed, top of the target range, ECB, deposit facility rate, BoE, Bank Rate, BoJ, policy rate. Latest: ${banks.map((b) => `${b.name} ${level(b)}`).join(", ")}."`,
    },
    { from: `${SRC} As of `, to: ".</p>", html: `${SRC} As of ${dayName(iso(t))}.</p>` },
    { from: '<th scope="col">Since 2015</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Since 2015</th></tr></thead><tbody>${worldRows}</tbody>` },
    { from: "BIS central bank policy rates (WS_CBPOL), as of ", to: ".", html: `BIS central bank policy rates (WS_CBPOL), as of ${dayName(bisLast)}.` },
    { from: '<script type="application/json" id="cb-data">', to: "</script>", html: `<script type="application/json" id="cb-data">${asJsonScript(data)}</script>` },
  ];
  void getJson;
  return { t, parts };
}

export const centralBanksPage: PageBuilder = { key: "central-banks", everyMs: 6 * 3600_000, build: centralBuild };
