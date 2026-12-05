// crypto/prices: the whole market, the thirty largest coins' moves and every coin's row,
// from one CoinGecko market fetch (shared with the coin pages' live figures) plus the
// stablecoin category. Rules matched to the old page: see the comments.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { esc, money, pctSpan, price as priceOf, signed, stamp } from "./format";
import { markets, stablecoinCap, type Market } from "./sources";

const COINS: Record<string, { name: string; stable?: boolean }> = JSON.parse(readFileSync(join(import.meta.dir, "coins.json"), "utf8"));
const isPage = (id: string) => id === "bitcoin" || id in COINS;
const isStable = (id: string) => !!COINS[id]?.stable;

/** A number as Python prints a float: "59940.0", "0.9993", "3.505e-06". */
export function pyNum(v: number): string {
  if (v !== 0 && Math.abs(v) < 1e-4) return v.toExponential().replace(/e([+-])(\d)$/, "e$10$2");
  const s = String(v);
  return /[.e]/.test(s) ? s : `${s}.0`;
}

/** The last seven days, a value every 4 hours (43 points), to 4 significant figures. */
function spark(m: Market): string {
  const p = m.sparkline_in_7d?.price ?? [];
  if (p.length < 2) return "";
  const out: string[] = [];
  for (let k = 0; k <= 42; k++) out.push(pyNum(Number(p[Math.round((k * (p.length - 1)) / 42)].toPrecision(4))));
  return out.join(",");
}

const row = (m: Market) => `<th scope="row"><a href="../../crypto/${m.id}/">${esc(m.name)}</a> <span class="cs-sym">${esc(m.symbol.toUpperCase())}</span></th>`;

/** The Moves table: tint 0.12 + 0.45 x (move / largest move in the column). */
function heat(list: Market[]) {
  const cols: ((m: Market) => number | null | undefined)[] = [
    (m) => m.price_change_percentage_24h,
    (m) => m.price_change_percentage_7d_in_currency,
    (m) => m.price_change_percentage_30d_in_currency,
    (m) => m.price_change_percentage_1y_in_currency,
  ];
  const max = cols.map((f) => Math.max(...list.map((m) => Math.abs(f(m) ?? 0))) || 1);
  const body = list
    .map((m) => {
      const cells = cols.map((f, c) => {
        const v = f(m);
        if (v == null) return '<td class="mk-na">n/a</td>';
        const rgb = v >= 0 ? "31,210,122" : "255,75,82";
        return `<td style="background:rgba(${rgb},${(0.12 + (0.45 * Math.abs(v)) / max[c]).toFixed(3)})">${signed(v)}</td>`;
      });
      return `<tr>${row(m)}${cells.join("")}</tr>`;
    })
    .join("");
  return `<table class="mk-heat"><thead><tr><th scope="col">Coin</th><th scope="col">Day</th><th scope="col">Week</th><th scope="col">Month</th><th scope="col">Year</th></tr></thead><tbody>${body}</tbody></table>`;
}

const kpi = (name: string, level: string, chg: string) =>
  `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;

export async function pricesParts() {
  const t = Date.now();
  const { byId, total } = await markets(Object.keys(COINS), true);
  const stableCap = await stablecoinCap();
  const st = stamp(t);
  // The hundred on the page: the coins with a page of their own, largest first.
  const list = [...byId.values()].filter((m) => isPage(m.id) && m.market_cap).sort((a, b) => b.market_cap - a.market_cap).slice(0, 100);
  const btc = byId.get("bitcoin")!, eth = byId.get("ethereum")!;
  const free = list.filter((m) => !isStable(m.id));
  const others = free.filter((m) => m.id !== "bitcoin" && m.id !== "ethereum");
  const otherCap = others.reduce((s, m) => s + m.market_cap, 0);
  const pct = (v: number) => (v / total) * 100;
  const bar = (label: string, v: number) => `<div class="mk-row"><span>${label}</span><i><b style="width:${pct(v).toFixed(2)}%"></b></i><span>${pct(v).toFixed(1)}%</span></div>`;

  const r1 = (v: number | null | undefined) => Math.round((v ?? 0) * 10);
  const rose = free.filter((m) => r1(m.price_change_percentage_24h) > 0).length;
  const fell = free.filter((m) => r1(m.price_change_percentage_24h) < 0).length;
  const byDay = [...free].filter((m) => m.price_change_percentage_24h != null).sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h);
  const best = byDay[0], worst = byDay.at(-1)!;

  const coinRow = (m: Market, i: number) =>
    `<tr id="c-${m.id}"><td class="cs-rank">${i + 1}</td><th scope="row"><a class="cs-name" href="../../crypto/${m.id}/">${esc(m.name)}</a> <span class="cs-sym">${esc(m.symbol.toUpperCase())}</span>${isStable(m.id) ? "<span class=cs-peg>pegged</span>" : ""}</th><td class="cs-price">${priceOf(m.current_price)}</td><td class="cs-day">${pctSpan(m.price_change_percentage_24h)}</td><td class="cs-week">${pctSpan(m.price_change_percentage_7d_in_currency ?? null)}</td><td class="mk-sp"><canvas data-sp="${spark(m)}" aria-hidden="true"></canvas></td><td class="cs-cap">${money(m.market_cap)}</td></tr>`;

  const parts: Part[] = [
    {
      from: '<p class="note__meta">',
      to: "</p>",
      html: `<p class="note__meta"><span>CoinGecko</span><span>Updated ${st}</span><span>Refreshed every 30 minutes</span></p>`,
    },
    {
      from: '<p class="fr__intro">The whole crypto market,',
      to: '<p class="fr__src">CoinGecko, ',
      html: `<p class="fr__intro">The whole crypto market, ${money(total)}, and who holds what share of it.</p>
        <div class="mk-bars">${bar("Bitcoin", btc.market_cap)}${bar("Ethereum", eth.market_cap)}${bar("Stablecoins", stableCap)}${bar(`The other ${others.length} of the hundred`, otherCap)}</div><p class="fr__src">CoinGecko, `,
    },
    { from: `<p class="fr__src">CoinGecko, `, to: ": the market value of every coin", html: `<p class="fr__src">CoinGecko, ${st}: the market value of every coin` },
    { from: '<div class="cs-scroll" data-view="free">', to: "</table>", html: `<div class="cs-scroll" data-view="free">${heat(free.slice(0, 30))}` },
    { from: '<div class="cs-scroll" data-view="all" hidden>', to: "</table>", html: `<div class="cs-scroll" data-view="all" hidden>${heat(list.slice(0, 30))}` },
    { from: '</div><p class="fr__src">CoinGecko, ', to: ". A day is the last 24 hours", html: `</div><p class="fr__src">CoinGecko, ${st}. A day is the last 24 hours` },
    {
      from: '<th scope="col">Market value</th></tr></thead><tbody>',
      to: "</tbody>",
      html: `<th scope="col">Market value</th></tr></thead><tbody>${list.map(coinRow).join("")}</tbody>`,
    },
    { from: '<p class="fr__src">CoinGecko, ', to: ". Prices and changes in US dollars", html: `<p class="fr__src">CoinGecko, ${st}. Prices and changes in US dollars` },
    {
      from: '<ul class="kpi">',
      to: "</aside>",
      html: `<ul class="kpi">${[
        kpi("Whole market", money(total), "every listed coin"),
        kpi("Bitcoin's share", `${pct(btc.market_cap).toFixed(1)}%`, money(btc.market_cap)),
        kpi("Ethereum's share", `${pct(eth.market_cap).toFixed(1)}%`, money(eth.market_cap)),
        kpi("Stablecoins", `${pct(stableCap).toFixed(1)}%`, money(stableCap)),
        kpi("Rose today", `${rose} of ${free.length}`, "not counting stablecoins"),
        kpi("Fell today", `${fell} of ${free.length}`, "not counting stablecoins"),
        kpi("Largest rise", esc(best.name), pctSpan(best.price_change_percentage_24h)),
        kpi("Largest fall", esc(worst.name), pctSpan(worst.price_change_percentage_24h)),
      ].join("")}</ul><p class="report__src">CoinGecko, ${st}.</p></aside>`,
    },
  ];
  return { t, parts };
}

export const pricesPage: PageBuilder = { key: "crypto/prices", everyMs: 25 * 60_000, build: pricesParts };
