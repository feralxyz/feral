// crypto/network: Bitcoin's hashrate, difficulty, pools, fees and Lightning from mempool.space's
// public API (no key).
//   Hashrate chart: daily estimates averaged over the 7 days to each day, every 2nd day from 2010.
//   Fees chart: the median and 90th-percentile fee rate of blocks over a year (every 2nd point).
//   Lightning globe: nodes that publish a place, grouped by town (0.1 degree), brighter with
//   more bitcoin in their channels (log scale). Country table: mempool.space's own counts.

import { getJson } from "../lib";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, esc, iso, monthName, money, pctSpan, signed, stamp, T, whole } from "./format";

const M = "https://mempool.space/api";
const mp = <T>(p: string) => getJson<T>(`${M}${p}`);
const HASH_START = "2010-01-01";

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;
const eh = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} ZH/s` : `${Math.round(v)} EH/s`);

export async function networkParts() {
  const t = Date.now();
  const st = stamp(t);

  // Hashrate: weekly averages, a value every 2 days.
  const hr = await mp<{ hashrates: { timestamp: number; avgHashrate: number }[]; currentHashrate: number }>("/v1/mining/hashrate/all");
  const daily = new Map<string, number>();
  for (const h of hr.hashrates) daily.set(iso(h.timestamp * 1000), h.avgHashrate / 1e18);
  const lastDay = [...daily.keys()].sort().at(-1)!;
  const weekly = (d: string) => {
    const xs: number[] = [];
    for (let k = 0; k < 7; k++) {
      const v = daily.get(iso(T(d) - k * DAY));
      if (v != null) xs.push(v);
    }
    return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  };
  const count = Math.floor((T(lastDay) - T(HASH_START)) / DAY / 2) + 1;
  const hashDays = [...Array(count)].map((_, i) => iso(T(HASH_START) + i * 2 * DAY));
  const hashV = hashDays.map((d) => {
    const v = weekly(d);
    return v == null ? null : Number(v.toPrecision(4));
  });
  const nowW = weekly(lastDay)!;
  const yearAgo = weekly(iso(T(lastDay) - 365 * DAY));
  let best = 0, bestDay = HASH_START;
  hashDays.forEach((d, i) => {
    if ((hashV[i] ?? 0) > best) (best = hashV[i]!), (bestDay = d);
  });
  const current = hr.currentHashrate / 1e18;

  // Difficulty, pools, fees, the queue, the price.
  const diff = await mp<{ progressPercent: number; difficultyChange: number; estimatedRetargetDate: number; remainingBlocks: number; previousRetarget: number; timeAvg: number }>("/v1/difficulty-adjustment");
  const pools = await mp<{ blockCount: number; pools: { name: string; blockCount: number }[] }>("/v1/mining/pools/1m");
  const fees = await mp<{ fastestFee: number }>("/v1/fees/recommended");
  const queue = await mp<{ count: number; vsize: number }>("/mempool");
  const usd = (await mp<{ USD: number }>("/v1/prices")).USD;
  const rates = await mp<{ timestamp: number; avgFee_50: number; avgFee_90: number }[]>("/v1/mining/blocks/fee-rates/1y");
  const every2 = rates.filter((_, i) => (rates.length - 1 - i) % 2 === 0);

  // Lightning.
  const ln = (await mp<{ latest: { node_count: number; channel_count: number; total_capacity: number; tor_nodes: number } }>("/v1/lightning/statistics/latest")).latest;
  const countries = await mp<{ name: { en: string }; count: number; share: number; capacity: string }[]>("/v1/lightning/nodes/countries");
  const world = await mp<{ nodes: [number, number, string, string, number, number, ...unknown[]][] }>("/v1/lightning/nodes/world");
  const towns = new Map<string, { lon: number; lat: number; cap: number }>();
  for (const n of world.nodes) {
    const lon = Math.round(n[0] * 10) / 10, lat = Math.round(n[1] * 10) / 10;
    const k = `${lon},${lat}`;
    const x = towns.get(k) ?? { lon, lat, cap: 0 };
    x.cap += Number(n[4]) || 0;
    towns.set(k, x);
  }
  const maxCap = Math.max(1, ...[...towns.values()].map((x) => x.cap));
  const points = [...towns.values()]
    .sort((a, b) => b.cap - a.cap)
    .map((x) => [x.lon, x.lat, x.cap > 1 ? Math.round((Math.log(x.cap) / Math.log(maxCap)) * 100) / 100 : 0]);
  const lnBtc = ln.total_capacity / 1e8;

  const top = [...pools.pools].sort((a, b) => b.blockCount - a.blockCount);
  const share = (n: number) => (n / pools.blockCount) * 100;
  const poolRows = [...top.slice(0, 8).map((p) => [p.name, p.blockCount] as const), ["Every other pool", top.slice(8).reduce((s, p) => s + p.blockCount, 0)] as const]
    .map(([name, n]) => `<div class="mk-row"><span>${esc(name)}</span><i><b style="width:${(share(n) * 2).toFixed(1)}%"></b></i><span>${share(n).toFixed(1)}%</span></div>`)
    .join("");
  const top3 = top.slice(0, 3).reduce((s, p) => s + share(p.blockCount), 0);
  const lnRows = [...countries]
    .sort((a, b) => b.count - a.count)
    .slice(0, 12)
    .map((c) => `<tr><th scope="row">${esc(c.name.en)}</th><td>${whole(c.count)}</td><td>${c.share.toFixed(1)}%</td><td>${whole(Number(c.capacity) / 1e8)} BTC</td></tr>`)
    .join("");
  const ehNow = Math.round(nowW);
  const yoy = yearAgo ? (nowW / yearAgo - 1) * 100 : null;
  const yoySpan = yoy == null ? "" : `, <span class="${Math.round(yoy) > 0 ? "up" : Math.round(yoy) < 0 ? "down" : ""}">${signed(yoy, 0)}</span> on a year ago`;
  const payment = (fees.fastestFee * 140 * usd) / 1e8;

  const data = {
    hash: {
      start: HASH_START,
      step: 2,
      v: hashV,
      marks: [{ i: 2101, fall: -52, text: "China bans mining, 2021" }],
      halvings: ["2012-11-28", "2016-07-09", "2020-05-11", "2024-04-20"],
    },
    fees: { t: every2.map((r) => r.timestamp), mid: every2.map((r) => r.avgFee_50), top: every2.map((r) => r.avgFee_90) },
  };

  const parts: Part[] = [
    { from: '<p class="note__meta">', to: "</p>", html: `<p class="note__meta"><span>mempool.space</span><span>Updated ${st}</span><span>Refreshed every 30 minutes</span></p>` },
    { from: '<p class="cg__fig">', to: "</p>", html: `<p class="cg__fig">${whole(ln.node_count)}</p>` },
    {
      from: '<p class="cg__say">',
      to: "</p>",
      html: `<p class="cg__say">computers that move bitcoin in an instant. Each light is a town with some of the ${whole(world.nodes.length)} that say where they are; the rest keep it to themselves.</p>`,
    },
    {
      from: '<p class="visually-hidden">The Earth as lit at ',
      to: "</script>",
      html: `<p class="visually-hidden">The Earth as lit at ${st}, with a light at each town where Lightning nodes publish an address, brighter with more bitcoin in their channels. The countries are in the table below.</p>\n        <script type="application/json">${JSON.stringify({ asof: new Date(t).toISOString().slice(0, 19) + "+00:00", points })}</script>`,
    },
    {
      from: '<canvas class="vr__c" role="img" aria-label="Bitcoin\'s hashrate',
      to: '"></canvas>',
      html: `<canvas class="vr__c" role="img" aria-label="Bitcoin's hashrate, weekly average, since 2010, with the four halvings. Now ${ehNow} EH/s."></canvas>`,
    },
    {
      from: '<p class="vr__date dvh__fig" aria-hidden="true">',
      to: "</p>",
      html: `<p class="vr__date dvh__fig" aria-hidden="true"><b>${ehNow} EH/s</b><span>The computing power guarding Bitcoin: a billion billion guesses, ${ehNow} times over, every second</span></p>`,
    },
    {
      from: '<p class="fr__intro">Miners guess numbers',
      to: "</p>",
      html: `<p class="fr__intro">Miners guess numbers until one seals a block; the hashrate is how many guesses the whole network makes each second. It stands at ${ehNow} EH/s${yoySpan}; its highest week was ${eh(best)}, in ${monthName(bestDay)}. One EH/s is a billion billion guesses a second.</p>`,
    },
    {
      from: '<div class="mk-bars"><div class="mk-row"><span>This period</span>',
      to: "</section>",
      html: `<div class="mk-bars"><div class="mk-row"><span>This period</span><i><b style="width:${diff.progressPercent.toFixed(1)}%"></b></i><span>${Math.round(diff.progressPercent)}%</span></div></div>
        <p class="lens-read vm-read">${whole(diff.remainingBlocks)} blocks to the next change, about ${dayName(diff.estimatedRetargetDate)} · expected ${pctSpan(diff.difficultyChange)} · the last one ${pctSpan(diff.previousRetarget)} · blocks are taking ${(diff.timeAvg / 60000).toFixed(1)} minutes</p>
        <p class="fr__src">mempool.space, ${st}.</p></section>`,
    },
    {
      from: '<p class="fr__intro">The share of the last month',
      to: '<p class="fr__src">mempool.space: blocks',
      html: `<p class="fr__intro">The share of the last month's ${whole(pools.blockCount)} blocks found by each mining pool. No pool should come near half: the bars run to 50%.</p>
        <div class="mk-bars">${poolRows}</div><p class="fr__src">mempool.space: blocks`,
    },
    {
      from: '<p class="lens-read vm-read" data-read="fees" aria-live="polite">',
      to: "at Bitcoin's price of ",
      html: `<p class="lens-read vm-read" data-read="fees" aria-live="polite">Now: ${fees.fastestFee} sat/vB gets into the next block, about $${payment.toFixed(2)} for a plain payment · ${whole(queue.count)} transactions wait, ${Math.ceil(queue.vsize / 1e6)} blocks' worth</p>
        <p class="fr__src">mempool.space, ${st}. A plain payment is taken as 140 units of space, at Bitcoin's price of `,
    },
    { from: "at Bitcoin's price of ", to: ".</p>", html: `at Bitcoin's price of $${whole(usd)}.</p>` },
    { from: '<th scope="col">In channels</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">In channels</th></tr></thead><tbody>${lnRows}</tbody>` },
    { from: '<p class="fr__src">mempool.space. Of ', to: " are reached only through Tor", html: `<p class="fr__src">mempool.space. Of ${whole(ln.node_count)} nodes, ${whole(ln.tor_nodes)} are reached only through Tor` },
    { from: '<script type="application/json" id="nw-data">', to: "</script>", html: `<script type="application/json" id="nw-data">${JSON.stringify(data)}</script>` },
    {
      from: '<ul class="kpi">',
      to: "</aside>",
      html: `<ul class="kpi">${[
        kpi("Hashrate", `${Math.round(current)} EH/s`, "now"),
        kpi("Next difficulty", pctSpan(diff.difficultyChange), `in ${whole(diff.remainingBlocks)} blocks`),
        kpi("Next block", `${fees.fastestFee} sat/vB`, "fee to get in"),
        kpi("Waiting", whole(queue.count), "transactions"),
        kpi("Largest pool", esc(top[0].name), `${share(top[0].blockCount).toFixed(1)}% of blocks`),
        kpi("Top three pools", `${Math.round(top3)}%`, "of the last month's blocks"),
        kpi("Lightning nodes", whole(ln.node_count), `${whole(ln.channel_count)} channels`),
        kpi("In Lightning", `${whole(lnBtc)} BTC`, money(lnBtc * usd)),
      ].join("")}</ul><p class="report__src">mempool.space, ${st}.</p></aside>`,
    },
  ];
  return { t, parts };
}

export const networkPage: PageBuilder = { key: "crypto/network", everyMs: 25 * 60_000, build: networkParts };
