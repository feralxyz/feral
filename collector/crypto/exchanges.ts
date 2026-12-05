// crypto/exchanges: the day's trading on CoinGecko's 500 listed exchanges, added up by the country
// each declares as its seat. Places (globe position, island or not) from places.json; a country
// not in it is counted in the table but left off the globe.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { esc, money, stamp } from "./format";
import { coingecko, markets } from "./sources";

const PLACES: Record<string, [number, number, boolean]> = JSON.parse(readFileSync(join(import.meta.dir, "places.json"), "utf8"));
const COINS = JSON.parse(readFileSync(join(import.meta.dir, "coins.json"), "utf8"));

interface Exchange {
  name: string;
  country: string | null;
  trade_volume_24h_btc: number;
}

export async function exchangesParts() {
  const t = Date.now();
  const list: Exchange[] = [];
  for (const page of [1, 2]) list.push(...(await coingecko<Exchange[]>(`/exchanges?per_page=250&page=${page}`)));
  const { byId, total } = await markets(Object.keys(COINS), true);
  const btc = byId.get("bitcoin")!;

  const vol = list.reduce((s, e) => s + (e.trade_volume_24h_btc || 0), 0);
  const by = new Map<string, { v: number; ex: Exchange[] }>();
  let unnamed = 0;
  for (const e of list) {
    const v = e.trade_volume_24h_btc || 0;
    const c = e.country?.trim();
    if (!c) {
      unnamed += v;
      continue;
    }
    const x = by.get(c) ?? { v: 0, ex: [] };
    x.v += v;
    x.ex.push(e);
    by.set(c, x);
  }
  const countries = [...by]
    .map(([name, x]) => ({
      name,
      share: x.v / vol,
      n: x.ex.length,
      top: [...x.ex].sort((a, b) => (b.trade_volume_24h_btc || 0) - (a.trade_volume_24h_btc || 0)).slice(0, 3).map((e) => e.name),
      island: PLACES[name]?.[2] ?? false,
    }))
    .sort((a, b) => b.share - a.share);
  const islands = countries.filter((c) => c.island).reduce((s, c) => s + c.share, 0);
  const places = countries
    .filter((c) => PLACES[c.name])
    .map((c) => ({ name: c.name, lat: PLACES[c.name][0], lon: PLACES[c.name][1], share: Math.round(c.share * 1e5) / 1e5, n: c.n, top: c.top, island: c.island }));
  const asof = new Date(t).toISOString().slice(0, 19) + "+00:00";
  const st = stamp(t);
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  const rows = countries
    .slice(0, 12)
    .map((c) => `<tr><th scope="row">${esc(c.name)}${c.island ? " <span class=cs-peg>island</span>" : ""}</th><td class="cs-cap">${pct(c.share)}</td><td class="cs-price">${c.n}</td><td class="cg-top">${c.top.map(esc).join(", ")}</td></tr>`)
    .join("");

  const parts: Part[] = [
    {
      from: '<p class="note__meta">',
      to: "</p>",
      html: `<p class="note__meta"><span>The whole market ${money(total)}</span><span>Bitcoin ${((btc.market_cap / total) * 100).toFixed(1)}% of it</span><span>Data from CoinGecko, ${st}</span></p>`,
    },
    { from: '<p class="cg__fig">', to: "</p>", html: `<p class="cg__fig">${pct(islands)}</p>` },
    { from: '<p class="cg__say">', to: "</p>", html: `<p class="cg__say">of the day's trading on ${list.length} exchanges goes through exchanges registered on islands.</p>` },
    { from: '<p class="visually-hidden cg__read">The Earth as lit at ', to: " · each column", html: `<p class="visually-hidden cg__read">The Earth as lit at ${st} · each column` },
    {
      from: '<a class="lib-map__down" href="#cg-seats">Every seat</a>\n      <script type="application/json">',
      to: "</script>",
      html: `<a class="lib-map__down" href="#cg-seats">Every seat</a>\n      <script type="application/json">${JSON.stringify({ asof, count: list.length, places }).replace(/</g, "\\u003c")}</script>`,
    },
    {
      from: '<p class="cs-sub">Each exchange',
      to: "</p>",
      html: `<p class="cs-sub">Each exchange's volume over the last 24 hours, added up by the country it declares as its seat: where it is registered, not where its customers live. ${pct(unnamed / vol)} of the volume names no country.</p>`,
    },
    { from: '<th scope="col">Largest there</th></tr></thead><tbody>', to: "</tbody>", html: `<th scope="col">Largest there</th></tr></thead><tbody>${rows}</tbody>` },
    {
      from: '<p class="report__src">CoinGecko, ',
      to: "; the 12 largest here.",
      html: `<p class="report__src">CoinGecko, ${st}: the ${list.length} exchanges it lists, volume in bitcoin. ${countries.length} countries in all; the 12 largest here.`,
    },
  ];
  return { t, parts };
}

export const exchangesPage: PageBuilder = { key: "crypto/exchanges", everyMs: 3 * 3600_000, build: exchangesParts };
