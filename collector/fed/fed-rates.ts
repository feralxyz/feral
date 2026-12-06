// fed-rates: the policy rate, the FOMC calendar, what fed funds futures price, the Treasury
// curve, spreads, inflation and jobs, and real yields.
//   FRED: target range (DFEDTARU/L), EFFR, Treasury yields (DGS*), spreads (T10Y2Y, T10Y3M), real
//   yields and breakevens (DFII10, T5YIE, T10YIE, T5YIFR), monthly FEDFUNDS, CPI and core PCE
//   (y/y), UNRATE. Daily series: Friday closes until two years back, every day since.
//   FOMC calendar: federalreserve.gov. Futures: CBOT 30-day fed funds (ZQ) on Yahoo Finance.
//   The rate after each meeting follows CME's method: each contract settles on its month's
//   average effective rate; a meeting followed by a month without one takes that month's rate,
//   otherwise the meeting month's rate with the days before the decision taken out.

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, monthName, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { fred } from "../fred";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CODES = "FGHJKMNQUVXZ";
const TENORS: [string, number, string][] = [
  ["1M", 0.0833, "DGS1MO"], ["3M", 0.25, "DGS3MO"], ["6M", 0.5, "DGS6MO"], ["1Y", 1, "DGS1"], ["2Y", 2, "DGS2"], ["3Y", 3, "DGS3"],
  ["5Y", 5, "DGS5"], ["7Y", 7, "DGS7"], ["10Y", 10, "DGS10"], ["20Y", 20, "DGS20"], ["30Y", 30, "DGS30"],
];

type S = Map<string, number>;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // m 0-based
const monthBack = (d: string, n = 1) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};
/** The last [date, value] on or before `d`. */
function onOrBefore(s: S, d: string): [string, number] | null {
  let best: [string, number] | null = null;
  for (const [k, v] of s) if (k <= d && (!best || k > best[0])) best = [k, v];
  return best;
}
const lastOf = (s: S) => [...s].sort((a, b) => (a[0] < b[0] ? -1 : 1)).at(-1)!;
const prevOf = (s: S, d: string) => onOrBefore(s, iso(T(d) - DAY));
const short = (d: string) => dayName(d).replace(/ \d{4}$/, ""); // "3 Dec"

/** Time in New York: { day: "5 Dec 2026", time: "12:30 pm" }. */
function et(t: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { day: `${p.day} ${MONTHS[Number(p.month) - 1]} ${p.year}`, time: `${p.hour}:${p.minute} ${p.dayPeriod.toLowerCase()}` };
}
/** UTC instant of a New York wall time on a day. */
function etInstant(day: string, hh: number) {
  const guess = Date.parse(`${day}T${String(hh).padStart(2, "0")}:00:00Z`);
  const off = new Date(guess).toLocaleString("en-US", { timeZone: "America/New_York", hour: "numeric", hour12: false });
  return guess + (hh - Number(off)) * 3600_000;
}

const bpSpan = (v: number) => {
  const r = Math.round(v);
  return r === 0 ? "0bp" : `<span class="mv mv--${r > 0 ? "up" : "down"}">${r > 0 ? "+" : MINUS}${Math.abs(r)}bp</span>`;
};
const bpPlain = (v: number) => {
  const r = Math.round(v);
  return `${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r)}bp`;
};
const stepName = (k: number) => (k === 0 ? "Hold" : k > 0 ? `Hike ${25 * k} bp` : `Cut ${25 * -k} bp`);

export interface Meeting {
  start: string;
  end: string; // the decision day
  sep: boolean; // with projections
}

/** FOMC meetings from the Fed's calendar page. */
export async function fomcCalendar(): Promise<Meeting[]> {
  const res = await fetch("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Fed calendar ${res.status}`);
  const html = await res.text();
  const out: Meeting[] = [];
  const years = [...html.matchAll(/(\d{4}) FOMC Meetings/g)];
  years.forEach((y, i) => {
    const year = Number(y[1]);
    const part = html.slice(y.index!, years[i + 1]?.index ?? html.length);
    for (const m of part.matchAll(/fomc-meeting__month[^>]*>\s*(?:<[^>]+>)*\s*([A-Za-z/]+)\s*(?:<[^>]+>\s*)*<\/div>\s*<div[^>]*fomc-meeting__date[^>]*>\s*(?:<[^>]+>)*\s*([\d\-*()A-Za-z ]+?)\s*</g)) {
      const months = m[1].split("/").map((x) => FULL.findIndex((f) => f.startsWith(x.slice(0, 3))));
      const dm = m[2].match(/(\d+)-(\d+)(\*)?/);
      if (!dm || months[0] < 0) continue; // notation votes and the like
      const m2 = months[1] ?? months[0];
      const sd = `${year}-${String(months[0] + 1).padStart(2, "0")}-${dm[1].padStart(2, "0")}`;
      const ed = `${year}-${String(m2 + 1).padStart(2, "0")}-${dm[2].padStart(2, "0")}`;
      // Projections come with the March, June, September and December meetings (the Fed marks
      // them only once a year's schedule is final).
      out.push({ start: sd, end: ed, sep: !!dm[3] || [2, 5, 8, 11].includes(m2) });
    }
  });
  if (out.length < 8) throw new Error("Fed calendar: meetings not found");
  return out.sort((a, b) => (a.end < b.end ? -1 : 1));
}

interface Contract {
  month: string; // "2026-12"
  closes: S;
  price: number;
  at: number;
}

async function futures(t: number): Promise<Contract[]> {
  const out: Contract[] = [];
  const d = new Date(t);
  for (let k = 0; k < 12; k++) {
    const y = d.getUTCFullYear() + Math.floor((d.getUTCMonth() + k) / 12), m = (d.getUTCMonth() + k) % 12;
    const sym = `ZQ${CODES[m]}${String(y).slice(2)}.CBT`;
    const r = await getJson<{ chart: { result: { meta: { regularMarketPrice: number; regularMarketTime: number; gmtoffset: number }; timestamp: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] | null } }>(
      `https://query1.finance.yahoo.com/v8/finance/chart/${sym}?range=3mo&interval=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" } },
    );
    const res = r.chart.result?.[0];
    if (!res) throw new Error(`Yahoo ${sym}: no data`);
    const closes: S = new Map();
    res.timestamp.forEach((ts, i) => {
      const c = res.indicators.quote[0].close[i];
      if (c != null) closes.set(iso((ts + res.meta.gmtoffset) * 1000), c);
    });
    out.push({ month: `${y}-${String(m + 1).padStart(2, "0")}`, closes, price: res.meta.regularMarketPrice, at: res.meta.regularMarketTime * 1000 });
    await Bun.sleep(300);
  }
  return out;
}

/** The expected rate after each meeting from the futures' prices (rate: month → implied average). */
function ratePath(meetings: Meeting[], rate: Map<string, number>, effr: number) {
  const mon = (d: string) => d.slice(0, 7);
  const has = new Set(meetings.map((m) => mon(m.end)));
  const nextMonth = (ym: string) => iso(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 1)).slice(0, 7);
  const prevMonth = (ym: string) => iso(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 2, 1)).slice(0, 7);
  const out: { m: Meeting; before: number; after: number }[] = [];
  let carry = effr;
  for (const m of meetings) {
    const ym = mon(m.end);
    if (!rate.has(ym)) break;
    const pm = prevMonth(ym);
    const before = out.length && !has.has(pm) && rate.has(pm) ? rate.get(pm)! : carry;
    const nm = nextMonth(ym);
    let after: number;
    if (!has.has(nm) && rate.has(nm)) after = rate.get(nm)!;
    else {
      const N = daysIn(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1), d = Number(m.end.slice(8, 10));
      after = (rate.get(ym)! * N - before * d) / (N - d);
    }
    out.push({ m, before, after });
    carry = after;
  }
  return out;
}

/** Weekly (Friday) closes until `cut`, daily from it: the dates any series has, values per series. */
function mixed(weekly: S[], daily: S[], cut: string) {
  const ds = new Set<string>();
  weekly.forEach((s) => s.forEach((_, d) => d < cut && ds.add(d)));
  daily.forEach((s) => s.forEach((_, d) => d >= cut && ds.add(d)));
  const dates = [...ds].sort();
  return { dates, values: weekly.map((w, i) => dates.map((d) => { const v = (d < cut ? w : daily[i]).get(d); return v == null ? null : r2(v); })) };
}

export async function fedBuild() {
  const t = Date.now();
  const today = iso(t);
  const yearAgo = monthBack(today, 14);
  const m = async (id: string, o = {}) => new Map(await fred(id, o)) as S;

  const upper = await m("DFEDTARU", { start: "2008-12-16" });
  const lower = await m("DFEDTARL", { start: "2008-12-16" });
  const effrS = await m("EFFR", { start: yearAgo });
  const dgs: S[] = [];
  for (const [, , id] of TENORS) dgs.push(await m(id, { start: yearAgo }));

  const spW = [await m("T10Y2Y", { start: "1976-06-01", frequency: "wef", aggregation: "eop" }), await m("T10Y3M", { start: "1976-06-01", frequency: "wef", aggregation: "eop" })];
  const reIds = ["DFII10", "T5YIE", "T10YIE", "T5YIFR"];
  const reW: S[] = [];
  for (const id of reIds) reW.push(await m(id, { start: "2003-01-01", frequency: "wef", aggregation: "eop" }));
  const lastSp = [...spW[0].keys()].sort().at(-1)!;
  const cut = monthBack(lastSp, 24);
  const spD = [await m("T10Y2Y", { start: cut }), await m("T10Y3M", { start: cut })];
  const reD: S[] = [];
  for (const id of reIds) reD.push(await m(id, { start: cut }));

  const macIds: [string, string, string][] = [["Fed funds", "FEDFUNDS", "lin"], ["CPI", "CPIAUCSL", "pc1"], ["Core PCE", "PCEPILFE", "pc1"], ["Unemployment", "UNRATE", "lin"]];
  const mac: S[] = [];
  for (const [, id, units] of macIds) mac.push(await m(id, { start: "1960-01-01", units }));

  const meetings = await fomcCalendar();
  const fut = await futures(t);

  // ---- The policy rate.
  const [upD, up] = lastOf(upper), lo = lower.get(upD) ?? lastOf(lower)[1];
  let changeDay = upD, changeBp = 0;
  {
    const days = [...upper.keys()].sort();
    for (let i = days.length - 1; i > 0; i--) {
      const a = upper.get(days[i])!, b = upper.get(days[i - 1])!;
      if (a !== b) {
        changeDay = days[i];
        changeBp = (a - b) * 100;
        break;
      }
    }
  }
  const [effrD, effr] = lastOf(effrS);
  const effrPrev = prevOf(effrS, effrD)!;
  const rangeTxt = `${lo.toFixed(2)} to ${up.toFixed(2)}%`;

  // ---- Meetings: the last one held, the next, and five more.
  const nowEt = et(t);
  const decided = (mt: Meeting) => etInstant(mt.end, 14) + 3600_000 < t;
  const nextI = meetings.findIndex((mt) => !decided(mt));
  const shown = meetings.slice(Math.max(0, nextI - 1), nextI + 6);
  const fmtMeet = (mt: Meeting) => {
    const [a, b] = [new Date(T(mt.start)), new Date(T(mt.end))];
    return a.getUTCMonth() === b.getUTCMonth()
      ? `${a.getUTCDate()} and ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`
      : `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} and ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
  };
  const heldLabel = (mt: Meeting) => {
    const before = onOrBefore(upper, mt.end)?.[1], after = onOrBefore(upper, iso(T(mt.end) + 2 * DAY))?.[1];
    if (before == null || after == null) return "";
    const bp = Math.round((after - before) * 100);
    return bp === 0 ? "Held" : bp > 0 ? `Raised ${bp} bp` : `Cut ${-bp} bp`;
  };
  const meetLis = shown
    .map((mt, i) => {
      const isPast = decided(mt), isNext = meetings.indexOf(mt) === nextI;
      const label = isPast ? heldLabel(mt) : isNext ? (mt.sep ? "Next, with projections" : "Next") : mt.sep ? "With projections" : "";
      return `<li${isPast ? ' class="is-past"' : isNext ? " class=is-next" : ""}><span>${fmtMeet(mt)}</span><span>${label}</span></li>`;
      void i;
    })
    .join("");
  const next = meetings[nextI];
  const nextAt = etInstant(next.end, 14);
  const nextIso = new Date(nextAt).toISOString().replace(".000Z", "+00:00");

  // ---- What futures price.
  const implied = new Map(fut.map((c) => [c.month, 100 - c.price]));
  const upcoming = meetings.slice(nextI);
  const path = ratePath(upcoming, implied, effr);
  const agoDay = monthBack(today);
  const agoAt = fut[0].closes.size ? onOrBefore(fut[0].closes, agoDay)?.[0] : undefined;
  const impliedAgo = new Map<string, number>();
  if (agoAt) for (const c of fut) { const v = onOrBefore(c.closes, agoAt); if (v) impliedAgo.set(c.month, 100 - v[1]); }
  const effrAgo = agoAt ? onOrBefore(effrS, iso(T(agoAt) - DAY))?.[1] ?? effr : effr;
  const pathAgo = agoAt ? ratePath(meetings.filter((mt) => mt.end > agoAt), impliedAgo, effrAgo) : [];
  const agoBy = new Map(pathAgo.map((p) => [p.m.end, p.after]));
  const first = path[0];
  const change = (first.after - first.before) * 100;
  const steps = change / 25, n = Math.floor(steps), frac = steps - n;
  const probs = [n - 2, n - 1, n, n + 1].map((k) => [k, k === n ? 1 - frac : k === n + 1 ? frac : 0] as [number, number]);
  const probsLis = probs.map(([k, p]) => `<li><span class="fr-p__n">${stepName(k)}</span><span class="fr-p__bar"><i style="width:${Math.round(p * 100)}%"></i></span><span class="fr-p__v">${Math.round(p * 100)}%</span></li>`).join("");
  const likely = [...probs].sort((a, b) => b[1] - a[1])[0];
  const pricedAt = Math.round(Math.max(...fut.map((c) => c.at)) / 60_000) * 60_000;
  const priced = et(pricedAt);
  const mLabel = (d: string) => `${MONTHS[Number(d.slice(5, 7)) - 1]} '${d.slice(2, 4)}`;

  // ---- The curve.
  const [curveDay] = lastOf(dgs[8]);
  const at = (d: string) => dgs.map((s) => { const v = onOrBefore(s, d); return v ? v[1] : null; });
  const dayAt = (d: string) => onOrBefore(dgs[8], d)![0];
  const d1 = prevOf(dgs[8], curveDay)![0], w1 = dayAt(iso(T(curveDay) - 7 * DAY)), m1 = dayAt(monthBack(curveDay)), y1 = dayAt(monthBack(curveDay, 12));
  const curve = {
    tenors: TENORS.map((x) => x[0]),
    years: TENORS.map((x) => x[1]),
    curves: { now: at(curveDay), "1W": at(w1), "1M": at(m1), "1Y": at(y1) },
    dates: { now: dayName(curveDay), "1D": dayName(d1), "1W": dayName(w1), "1M": dayName(m1), "1Y": dayName(y1) },
  };

  // ---- Spreads, macro, real yields.
  const sp = mixed(spW, spD, cut);
  const re = mixed(reW, reD, cut);
  const macDates = new Set<string>();
  mac.forEach((s) => s.forEach((_, d) => macDates.add(d)));
  const md = [...macDates].sort();
  const macro = { dates: md, series: macIds.map(([name], i) => ({ name, values: md.map((d) => (mac[i].has(d) ? r2(mac[i].get(d)!) : null)) })) };
  const data = {
    curve,
    path: { meetings: path.map((p) => mLabel(p.m.end)), now: path.map((p) => r4(p.after)), ago: path.map((p) => (agoBy.has(p.m.end) ? r4(agoBy.get(p.m.end)!) : null)), ago_label: agoAt ? `Priced ${dayName(agoAt)}` : "", ref: effr },
    spreads: { dates: sp.dates, series: [{ name: "2s10s", values: sp.values[0] }, { name: "3m10y", values: sp.values[1] }] },
    macro,
    real: { dates: re.dates, series: reIds.map((_, i) => ({ name: ["10Y real", "5Y breakeven", "10Y breakeven", "5y5y"][i], values: re.values[i] })) },
  };

  // ---- The aside.
  const lastWith = (s: S) => {
    const [d, v] = lastOf(s);
    const p = prevOf(s, d);
    return { d, v, chg: p ? (v - p[1]) * 100 : 0 };
  };
  const two = lastWith(dgs[4]), ten = lastWith(dgs[8]);
  const s210 = lastWith(spD[0]), s310 = lastWith(spD[1]), real10 = lastWith(reD[0]), be10 = lastWith(reD[2]);
  const pce = lastOf(mac[2]);
  const kpi = (name: string, level: string, chg: string) => `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;
  const aside = [
    kpi("Target range", rangeTxt, `${bpSpan(changeBp)} on ${short(changeDay)}`),
    kpi("Effective rate", `${effr.toFixed(2)}%`, `${bpSpan((effr - effrPrev[1]) * 100)} on ${short(effrD)}`),
    kpi("Next FOMC", short(next.end), `${stepName(likely[0])} ${Math.round(likely[1] * 100)}%`),
    kpi("2Y yield", `${two.v.toFixed(2)}%`, `${bpSpan(two.chg)} on ${short(two.d)}`),
    kpi("10Y yield", `${ten.v.toFixed(2)}%`, `${bpSpan(ten.chg)} on ${short(ten.d)}`),
    kpi("2s10s", bpPlain(s210.v * 100), `${bpSpan(s210.chg)} on ${short(s210.d)}`),
    kpi("3m10y", bpPlain(s310.v * 100), `${bpSpan(s310.chg)} on ${short(s310.d)}`),
    kpi("10Y real", `${real10.v.toFixed(2)}%`, `${bpSpan(real10.chg)} on ${short(real10.d)}`),
    kpi("10Y breakeven", `${be10.v.toFixed(2)}%`, `${bpSpan(be10.chg)} on ${short(be10.d)}`),
    kpi("Core PCE", `${pce[1].toFixed(1)}%`, `y/y, ${monthName(pce[0])}`),
  ].join("");

  const cdTime = et(nextAt);
  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>Federal Reserve, US Treasury, FRED, CBOT futures</span><span>Updated ${nowEt.day}, ${nowEt.time} ET</span><span>Refreshed every 30 minutes</span></p>` },
    { from: '"next":"', to: '"', html: `"next":"${nextIso}"` },
    {
      from: '<div class="fr__now">',
      to: "</ol>",
      html: `<div class="fr__now"><div class="fr__rate"><span class="fr__label">Target range</span><span class="fr__big">${rangeTxt}</span><span class="fr__sub">Effective rate ${effr.toFixed(2)}%, ${short(effrD)}. Last change ${bpSpan(changeBp)} on ${dayName(changeDay)}.</span></div><div class="fr__next"><span class="fr__label">Next FOMC decision</span><span class="fr__big">${dayName(next.end)}, ${cdTime.time} ET</span><div class="fr__cd" id="fr-cd" data-target="${nextIso}" role="timer" aria-label="Time to the decision"><span><b data-cd="d">00</b><i>days</i></span><span><b data-cd="h">00</b><i>hours</i></span><span><b data-cd="m">00</b><i>min</i></span><span><b data-cd="s">00</b><i>sec</i></span></div></div></div><ol class="fr__meet" aria-label="FOMC meetings">${meetLis}</ol>`,
    },
    { from: "(EFFR); Federal Reserve, FOMC calendar. Updated ", to: "</p>", html: `(EFFR); Federal Reserve, FOMC calendar. Updated ${nowEt.day}, ${nowEt.time} ET.</p>` },
    { from: '<div class="fr__probs">', to: "</div>", html: `<div class="fr__probs"><p class="fr__label">Next meeting, ${dayName(next.end)}. Implied change ${bpSpan(change)}</p><ul>${probsLis}</ul></div>` },
    { from: "fed funds futures, priced ", to: " (Yahoo", html: `fed funds futures, priced ${priced.day}, ${priced.time} ET (Yahoo` },
    { from: "FRED (DGS1MO to DGS30). As of ", to: ".", html: `FRED (DGS1MO to DGS30). As of ${dayName(curveDay)}.` },
    { from: "US Treasury for the latest day. As of ", to: ".", html: `US Treasury for the latest day. As of ${dayName(sp.dates.at(-1)!)}.` },
    { from: "Latest month ", to: ".", html: `Latest month ${monthName(md.at(-1)!)}.` },
    { from: "T5YIFR). As of ", to: ".", html: `T5YIFR). As of ${dayName(re.dates.at(-1)!)}.` },
    { from: '<script type="application/json" id="fr-data">', to: "</script>", html: `<script type="application/json" id="fr-data">${asJsonScript(data)}</script>` },
    { from: '<ul class="kpi">', to: "</aside>", html: `<ul class="kpi">${aside}</ul><p class="report__src">Each figure with its own date. Sources in each panel.</p></aside>` },
  ];
  return { t, parts };
}

export const fedRatesPage: PageBuilder = { key: "fed-rates", everyMs: 25 * 60_000, build: fedBuild };
