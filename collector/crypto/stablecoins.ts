// crypto/stablecoins: stablecoins and DeFi from DefiLlama's free API (no key).
//   Charts: every 2nd day from 1 Jan 2019, in $bn: all stablecoins in circulation, and the value
//   locked in DeFi across every chain.
//   Coins: the twelve largest; "Month" left out (n/a) where DefiLlama has no figure a month back.

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, esc, iso, MINUS, monthName, money, pctSpan, stamp } from "./format";

const START = Date.UTC(2019, 0, 1) / 1000;
const MECH: Record<string, [string, string]> = {
  "fiat-backed": ["Dollars and bills", "Dollars and Treasury bills"],
  "crypto-backed": ["Other coins", "Other coins as collateral"],
  "crytpo-backed": ["Other coins", "Other coins as collateral"], // DefiLlama's spelling on some coins
  algorithmic: ["A formula", "A formula"],
};

interface Pegged {
  name: string;
  symbol: string;
  pegType: string;
  pegMechanism: string;
  price: number | null;
  circulating: Record<string, number>;
  circulatingPrevMonth?: Record<string, number>;
}

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;
/** "45%", or "0.1%" under one percent. */
const share = (v: number) => (v >= 1 ? `${Math.round(v)}%` : `${v.toFixed(1)}%`);
const bars = (rows: [string, number][]) =>
  rows.map(([label, v]) => `<div class="mk-row"><span>${esc(label)}</span><i><b style="width:${v.toFixed(1)}%"></b></i><span>${share(v)}</span></div>`).join("");
const pct2 = (v: number) => {
  const r = Number(v.toFixed(2));
  return `<span class="${r > 0 ? "up" : r < 0 ? "down" : ""}">${r > 0 ? "+" : r < 0 ? MINUS : ""}${Math.abs(r).toFixed(2)}%</span>`;
};
const bn = (v: number) => `$${Math.round(v / 1e9)}bn`;

/** Every 2nd day from 2019 (seconds), with the day's value in $bn, from a daily series. */
function every2(byDay: Map<number, number>) {
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const last = days.at(-1)!;
  const t: number[] = [], v: (number | null)[] = [];
  for (let s = START; s <= last; s += 2 * 86400) {
    t.push(s);
    const x = byDay.get(s);
    v.push(x == null ? null : Math.round(x / 1e6) / 1e3);
  }
  return { t, v };
}

export async function stablecoinsParts() {
  const t = Date.now();
  const st = stamp(t);

  const coins = (await getJson<{ peggedAssets: Pegged[] }>("https://stablecoins.llama.fi/stablecoins?includePrices=true")).peggedAssets;
  const usdOf = (c: Pegged, m: Record<string, number> | undefined) => (m?.[c.pegType] ?? 0) * (c.pegType === "peggedUSD" ? 1 : (c.price ?? 0));
  const live = coins.map((c) => ({ c, v: usdOf(c, c.circulating), prev: usdOf(c, c.circulatingPrevMonth) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const total = live.reduce((s, x) => s + x.v, 0);
  const dollarCoins = live.filter((x) => x.c.pegType === "peggedUSD").length;

  const hist = await getJson<{ date: string; totalCirculatingUSD: Record<string, number> }[]>("https://stablecoins.llama.fi/stablecoincharts/all");
  const sByDay = new Map<number, number>();
  for (const r of hist) sByDay.set(Number(r.date), Object.values(r.totalCirculatingUSD ?? {}).reduce((s, x) => s + (x || 0), 0));
  const chains = await getJson<{ name: string; totalCirculatingUSD: Record<string, number> }[]>("https://stablecoins.llama.fi/stablecoinchains");
  const tvlHist = await getJson<{ date: number; tvl: number }[]>("https://api.llama.fi/v2/historicalChainTvl");
  const tByDay = new Map<number, number>(tvlHist.map((r) => [r.date, r.tvl]));
  const tvlChains = await getJson<{ name: string; tvl: number }[]>("https://api.llama.fi/v2/chains");
  const protocols = await getJson<{ name: string; category: string; tvl: number; change_7d: number | null }[]>("https://api.llama.fi/protocols");

  // How many there are.
  const sDays = [...sByDay.keys()].sort((a, b) => a - b);
  const sLast = sByDay.get(sDays.at(-1)!)!;
  const sYear = sByDay.get(sDays.at(-1)! - 365 * 86400);
  let sRec = 0, sRecDay = 0;
  for (const d of sDays) if (sByDay.get(d)! > sRec) (sRec = sByDay.get(d)!), (sRecDay = d);

  // Who issues them.
  const coinRows = live
    .slice(0, 12)
    .map(({ c, v, prev }) => {
      // A swing past 30% in a month is a coin moving to a new contract, which DefiLlama counts as new supply.
      const chg = prev > 0 ? (v / prev - 1) * 100 : null;
      const month = chg != null && Math.abs(chg) <= 30 ? pctSpan(chg) : "n/a";
      const peg = c.price != null && c.pegType === "peggedUSD" ? pct2((c.price - 1) * 100) : "n/a";
      return `<tr><th scope="row">${esc(c.name)} <span class="cs-sym">${esc(c.symbol)}</span></th><td>${money(v)}</td><td>${((v / total) * 100).toFixed(1)}%</td><td>${month}</td><td class="sd-l">${MECH[c.pegMechanism]?.[0] ?? "Other"}</td><td>${peg}</td></tr>`;
    })
    .join("");

  // What backs them.
  const byMech = new Map<string, number>();
  for (const x of live) {
    const label = MECH[x.c.pegMechanism]?.[1] ?? "A formula";
    byMech.set(label, (byMech.get(label) ?? 0) + x.v);
  }
  const mechRows = ["Dollars and Treasury bills", "Other coins as collateral", "A formula"].map((l) => [l, ((byMech.get(l) ?? 0) / total) * 100] as [string, number]);

  // Where they live.
  const chainV = chains.map((c) => [c.name, Object.values(c.totalCirculatingUSD ?? {}).reduce((s, x) => s + (x || 0), 0)] as [string, number]);
  const chainTotal = chainV.reduce((s, [, v]) => s + v, 0);
  const chainRows = chainV.sort((a, b) => b[1] - a[1]).slice(0, 7).map(([n, v]) => [n, (v / chainTotal) * 100] as [string, number]);

  // DeFi.
  const tDays = [...tByDay.keys()].sort((a, b) => a - b);
  const tLast = tByDay.get(tDays.at(-1)!)!;
  let tRec = 0, tRecDay = 0;
  for (const d of tDays) if (tByDay.get(d)! > tRec) (tRec = tByDay.get(d)!), (tRecDay = d);
  const tvlTotal = tvlChains.reduce((s, c) => s + (c.tvl || 0), 0);
  const tvlRows = [...tvlChains].sort((a, b) => b.tvl - a.tvl).slice(0, 7).map((c) => [c.name, (c.tvl / tvlTotal) * 100] as [string, number]);
  const prots = protocols
    .filter((p) => p.category !== "CEX" && p.tvl > 0)
    .sort((a, b) => b.tvl - a.tvl)
    .slice(0, 12)
    .map((p) => ({ ...p, name: p.name.endsWith(` ${p.category}`) ? p.name.slice(0, -p.category.length - 1) : p.name })); // "Lido Liquid Staking" → "Lido"
  const protRows = prots.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td class="sd-l">${esc(p.category)}</td><td>${money(p.tvl)}</td><td>${pctSpan(p.change_7d ?? null)}</td></tr>`).join("");

  const tether = live.find((x) => x.c.symbol === "USDT"), usdc = live.find((x) => x.c.symbol === "USDC");
  const chainPct = (n: string) => chainRows.find(([c]) => c === n)?.[1] ?? 0;
  const data = { total: every2(sByDay), tvl: every2(tByDay) };
  const dt = (s: number) => monthName(iso(s * 1000));
  void DAY;

  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>DefiLlama</span><span>Updated ${st}</span><span>Refreshed every 3 hours</span></p>` },
    {
      from: '<p class="lens-read vm-read" data-read="total" aria-live="polite">',
      to: "</section>",
      html: `<p class="lens-read vm-read" data-read="total" aria-live="polite">${bn(sLast)} at the last daily count${sYear ? `, ${pctSpan((sLast / sYear - 1) * 100)} in a year` : ""} · its record ${bn(sRec)} in ${dt(sRecDay)} · it fell by a third after Terra collapsed in May 2022</p>
        <p class="fr__src">DefiLlama, ${dollarCoins} stablecoins.</p></section>`,
    },
    { from: '<th scope="col">Off its peg</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Off its peg</th></tr></thead><tbody>${coinRows}</tbody>` },
    { from: '<p class="fr__src">DefiLlama, ', to: ". Month: the change", html: `<p class="fr__src">DefiLlama, ${st}. Month: the change` },
    { from: '<div class="mk-bars"><div class="mk-row"><span>Dollars and Treasury bills</span>', to: "</div></div>", html: `<div class="mk-bars">${bars(mechRows)}</div>` },
    { from: '<p class="fr__intro">The blockchains that carry the most stablecoins.</p>', to: "</div></div>", html: `<p class="fr__intro">The blockchains that carry the most stablecoins.</p>\n        <div class="mk-bars">${bars(chainRows)}</div>` },
    {
      from: '<p class="lens-read vm-read" data-read="tvl" aria-live="polite">',
      to: "</p>",
      html: `<p class="lens-read vm-read" data-read="tvl" aria-live="polite">${money(tLast)} locked today · its record ${bn(tRec)} in ${dt(tRecDay)}, ${pctSpan((tLast / tRec - 1) * 100)} from it</p>`,
    },
    { from: '<div class="mk-bars sd-gap">', to: "</div></div>", html: `<div class="mk-bars sd-gap">${bars(tvlRows)}</div>` },
    { from: '<th scope="col">Week</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Week</th></tr></thead><tbody>${protRows}</tbody>` },
    { from: '<p class="fr__src">DefiLlama, ', to: ". Exchanges are left out.", html: `<p class="fr__src">DefiLlama, ${st}. Exchanges are left out.` },
    { from: '<script type="application/json" id="sd-data">', to: "</script>", html: `<script type="application/json" id="sd-data">${JSON.stringify(data)}</script>` },
    {
      from: '<ul class="kpi">',
      to: "</aside>",
      html: `<ul class="kpi">${[
        kpi("Stablecoins", money(total), `${dollarCoins} coins`),
        kpi("Tether's share", tether ? `${Math.round((tether.v / total) * 100)}%` : "n/a", tether ? money(tether.v) : ""),
        kpi("USDC's share", usdc ? `${Math.round((usdc.v / total) * 100)}%` : "n/a", usdc ? money(usdc.v) : ""),
        kpi("Backed by dollars", `${Math.round(mechRows[0][1])}%`, "of all stablecoins"),
        kpi("On Ethereum", `${Math.round(chainPct("Ethereum"))}%`, "of stablecoins"),
        kpi("On Tron", `${Math.round(chainPct("Tron"))}%`, "of stablecoins"),
        kpi("Locked in DeFi", money(tLast), "every chain"),
        kpi("Largest protocol", esc(prots[0].name), money(prots[0].tvl)),
      ].join("")}</ul><p class="report__src">DefiLlama, ${st}.</p></aside>`,
    },
  ];
  return { t, parts };
}

export const stablecoinsPage: PageBuilder = { key: "crypto/stablecoins", everyMs: 3 * 3600_000, build: stablecoinsParts };
