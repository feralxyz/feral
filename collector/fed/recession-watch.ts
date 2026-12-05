// recession-watch: five US recession indicators from FRED, with NBER recessions (USREC).
//   Daily series (T10Y3M, BAA10Y) as Friday closes until two years back, every day since.
//   Changes are against the reading about a month before: a month for daily and monthly series,
//   four weeks for weekly ones.

import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, monthName, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { fred } from "../fred";

type Row = [string, number];
const monthBack = (d: string, n = 1) => {
  const t = new Date(T(d));
  t.setUTCMonth(t.getUTCMonth() - n);
  return iso(t.getTime());
};
const onOrBefore = (s: Row[], d: string) => {
  let best: Row | null = null;
  for (const r of s) if (r[0] <= d) best = r;
  return best;
};
const signed = (v: number, dp: number) => {
  const r = Number(v.toFixed(dp));
  return `${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(dp)}`;
};
const mvSpan = (v: number, dp: number, unit = "") => {
  const r = Number(v.toFixed(dp));
  const s = `${signed(v, dp)}${unit}`;
  return r === 0 ? s : `<span class="mv mv--${r > 0 ? "up" : "down"}">${s}</span>`;
};
const short = (d: string) => dayName(d).replace(/ \d{4}$/, "");
/** First day of the run, to the end, where `ok` holds. */
const since = (s: Row[], ok: (v: number) => boolean) => {
  let i = s.length - 1;
  while (i > 0 && ok(s[i - 1][1])) i--;
  return s[i][0];
};
/** Weekly closes before `cut`, daily from it. */
const mixed = (weekly: Row[], daily: Row[], cut: string) => [...weekly.filter((r) => r[0] < cut), ...daily.filter((r) => r[0] >= cut)];

export async function recessionBuild() {
  const t = Date.now();
  const curveD = await fred("T10Y3M", { start: "1982-01-01" });
  const curveW = await fred("T10Y3M", { start: "1982-01-01", frequency: "wef", aggregation: "eop" });
  const sahm = await fred("SAHMREALTIME", { start: "1970-01-01" });
  const icsa = await fred("ICSA", { start: "1970-01-01" });
  const ic4 = new Map(await fred("IC4WSA", { start: "1970-01-01" }));
  const baaD = await fred("BAA10Y", { start: "1986-01-01" });
  const baaW = await fred("BAA10Y", { start: "1986-01-01", frequency: "wef", aggregation: "eop" });
  const nfci = await fred("NFCI", { start: "1971-01-01" });
  const usrec = await fred("USREC", { start: "1970-01-01" });

  const last = (s: Row[]) => s.at(-1)!;
  const cutC = monthBack(last(curveD)[0], 24), cutB = monthBack(last(baaD)[0], 24);
  const curve = mixed(curveW, curveD, cutC), baa = mixed(baaW, baaD, cutB);
  const rec: [string, string][] = [];
  // [first month in recession, the trough month after its last]
  usrec.forEach(([d, v], i) => {
    if (v !== 1) return;
    const end = iso(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 1));
    if (i === 0 || usrec[i - 1][1] !== 1) rec.push([d, end]);
    else rec.at(-1)![1] = end;
  });
  const data = {
    curve: { dates: curve.map((r) => r[0]), values: curve.map((r) => Math.round(r[1] * 100)) },
    sahm: { dates: sahm.map((r) => r[0]), values: sahm.map((r) => Math.round(r[1] * 100) / 100), trigger: 0.5 },
    claims: {
      dates: icsa.map((r) => r[0]),
      series: [
        { name: "Weekly", values: icsa.map((r) => Math.round(r[1] / 100) / 10) },
        { name: "4-week average", values: icsa.map((r) => (ic4.has(r[0]) ? Math.round(ic4.get(r[0])! / 10) / 100 : null)) },
      ],
    },
    baa: { dates: baa.map((r) => r[0]), values: baa.map((r) => Math.round(r[1] * 100)) },
    nfci: { dates: nfci.map((r) => r[0]), values: nfci.map((r) => Math.round(r[1] * 1000) / 1000) },
    rec,
  };

  // The table.
  const [cD, cV] = last(curveD), cP = onOrBefore(curveD, monthBack(cD))!;
  const [sD, sV] = last(sahm), sP = sahm.at(-2)!;
  const lastTrig = [...sahm].reverse().find((r) => r[1] >= 0.5);
  const [iD, iV] = last(icsa), iP = onOrBefore(icsa, iso(T(iD) - 28 * DAY))!;
  const [bD, bV] = last(baaD), bP = onOrBefore(baaD, monthBack(bD))!;
  const bYear = baaD.filter((r) => r[0] > monthBack(bD, 12)).map((r) => Math.round(r[1] * 100));
  const [nD, nV] = last(nfci), nP = onOrBefore(nfci, iso(T(nD) - 28 * DAY))!;
  const bp = (v: number) => `${Math.round(v * 100) < 0 ? MINUS : ""}${Math.abs(Math.round(v * 100))} bp`;
  const row = (id: string, name: string, sub: string, fig: string, chg: string, sig: string, sigSub: string, date: string) =>
    `<tr><th scope="row"><a class="rw-name" href="#rw-${id}">${name}</a><span class="cb-sub">${sub}</span></th><td data-l="Latest"><span class="cb-fig">${fig}</span><span class="cb-sub">${chg}</span></td><td data-l="Signal"><span class="rw-sig">${sig}</span><span class="cb-sub">${sigSub}</span></td><td data-l="Date"><span class="rw-date">${date}</span></td></tr>`;
  const rows = [
    row("curve", "10Y-3M curve", "10-year less 3-month Treasury yield", bp(cV), `${mvSpan((cV - cP[1]) * 100, 0)} bp since ${short(cP[0])}`,
      cV < 0 ? "Inverted" : "Not inverted", cV < 0 ? `Below zero since ${dayName(since(curveD, (v) => v < 0))}` : `At or above zero since ${dayName(since(curveD, (v) => v >= 0))}`, dayName(cD)),
    row("sahm", "Sahm rule", "Rise in unemployment over its 12-month low", `${signed(sV, 2)} pp`, `${mvSpan(sV - sP[1], 2)} since ${monthName(sP[0])}`,
      sV >= 0.5 ? "At or above the 0.50 trigger" : "Below the 0.50 trigger", sV >= 0.5 ? `Since ${monthName(since(sahm, (v) => v >= 0.5))}` : lastTrig ? `Last at or above 0.50 in ${monthName(lastTrig[0])}` : "Never at 0.50 since 1970", monthName(sD)),
    row("claims", "Initial claims", "New claims for unemployment benefits, weekly", `${Math.round(iV / 1000)}k`, `${mvSpan((iV - iP[1]) / 1000, 0, "k")} since ${short(iP[0])}`,
      "No official threshold", `4-week average ${Math.round((ic4.get(iD) ?? 0) / 1000)}k`, `Week to ${dayName(iD)}`),
    row("baa", "Baa credit spread", "Baa corporate bonds over the 10-year Treasury", bp(bV), `${mvSpan((bV - bP[1]) * 100, 0)} bp since ${short(bP[0])}`,
      "No official threshold", `Past year: ${Math.min(...bYear)} to ${Math.max(...bYear)} bp`, dayName(bD)),
    row("nfci", "Chicago Fed NFCI", "National Financial Conditions Index", signed(nV, 2), `${mvSpan(nV - nP[1], 2)} since ${short(nP[0])}`,
      nV > 0 ? "Tighter than average" : "Looser than average", nV > 0 ? `Above zero since ${dayName(since(nfci, (v) => v > 0))}` : `At or below zero since ${dayName(since(nfci, (v) => v <= 0))}`, `Week to ${dayName(nD)}`),
  ].join("");

  const now = new Date(t);
  const etp = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(now).map((x) => [x.type, x.value]));
  const etStamp = `${etp.day} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(etp.month) - 1]} ${etp.year}, ${etp.hour}:${etp.minute} ${etp.dayPeriod.toLowerCase()} ET`;
  const label = (pre: string, tail: string): Part => ({ from: `aria-label="${pre} Latest `, to: '"', html: `aria-label="${pre} Latest ${tail}"` });

  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>FRED: Federal Reserve, BLS, Department of Labor, Moody's, Chicago Fed, NBER</span><span>Updated ${etStamp}</span><span>Refreshed every 6 hours</span></p>` },
    { from: '<th scope="col">Date</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Date</th></tr></thead><tbody>${rows}</tbody>` },
    label("10Y-3M Treasury curve, from Jan 1982, with NBER recessions shaded.", `${bp(cV)}, ${dayName(cD)}.`),
    label("Sahm rule, from 1970, with NBER recessions shaded.", `${signed(sV, 2)} pp, ${monthName(sD)}.`),
    label("Initial jobless claims, from 1970, with NBER recessions shaded.", `${Math.round(iV / 1000)}k, week to ${dayName(iD)}.`),
    label("Baa credit spread, from Jan 1986, with NBER recessions shaded.", `${bp(bV)}, ${dayName(bD)}.`),
    label("Chicago Fed National Financial Conditions Index, from Jan 1971, with NBER recessions shaded.", `${signed(nV, 2)}, week to ${dayName(nD)}.`),
    { from: "FRED (T10Y3M). As of ", to: ".", html: `FRED (T10Y3M). As of ${dayName(cD)}.` },
    { from: "(SAHMREALTIME), from the BLS unemployment rate. Latest month ", to: ".", html: `(SAHMREALTIME), from the BLS unemployment rate. Latest month ${monthName(sD)}.` },
    { from: "(ICSA, IC4WSA). Latest week to ", to: ".", html: `(ICSA, IC4WSA). Latest week to ${dayName(iD)}.` },
    { from: "(BAA10Y). As of ", to: ".", html: `(BAA10Y). As of ${dayName(bD)}.` },
    { from: "(NFCI). Latest week to ", to: ".", html: `(NFCI). Latest week to ${dayName(nD)}.` },
    { from: '<script type="application/json" id="rw-data">', to: "</script>", html: `<script type="application/json" id="rw-data">${asJsonScript(data)}</script>` },
  ];
  return { t, parts };
}

export const recessionPage: PageBuilder = { key: "recession-watch", everyMs: 6 * 3600_000, build: recessionBuild };
