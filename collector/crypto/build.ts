// Rebuilds the 99 coin pages (crypto/<slug>/index.html) from fresh data: price history, returns,
// months, the comparison with the other large coins, network activity, supply, exchanges and the
// live figures. Run once a day before the site is built (see .github/workflows/deploy.yml):
//   bun collector/crypto/build.ts            all coins
//   bun collector/crypto/build.ts aave pepe  some
// A coin whose data cannot be fetched keeps its page as it was; the 30-minute live figures
// (functions/crypto/_middleware.ts) still reach it.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DAY, esc, iso, monthName, stamp, T } from "./format";
import * as H from "./history";
import { applyLive, asJsonScript, liveCoin, type Live } from "./live";
import { cgExchanges, cgYear, coinMetrics, markets, type Market } from "./sources";

const ROOT = join(import.meta.dir, "..", "..");
const COINS: Record<string, { name: string; cm?: string; onchain?: string[]; stable?: boolean; exchanges?: boolean }> = JSON.parse(
  readFileSync(join(import.meta.dir, "coins.json"), "utf8"),
);
const pageFile = (slug: string) => join(ROOT, "crypto", slug, "index.html");
const DATA = /(<script type="application\/json" id="btc-data">)([\s\S]*?)(<\/script>)/;

/** Daily values from `start` to yesterday (gaps carry the last value), then today's price. */
function series(byDay: Map<string, number>, start: string, today: string, px: number): H.Series {
  const p: (number | null)[] = [];
  let last: number | null = null;
  for (let t = T(start); t < T(today); t += DAY) {
    const v = byDay.get(iso(t));
    if (v != null) last = Number(v.toPrecision(5)); // the pages keep five figures
    p.push(last);
  }
  p.push(Number(px.toPrecision(5)));
  return { start, p };
}

/** Yearly volatility (%), from the last 365 daily moves. */
function yearVol(s: H.Series) {
  const xs: number[] = [];
  for (let i = Math.max(1, s.p.length - 365); i < s.p.length; i++) {
    const a = s.p[i], b = s.p[i - 1];
    if (a && b) xs.push(Math.log(a / b));
  }
  if (xs.length < 200) return null;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
  return Math.round(sd * Math.sqrt(365) * 1e4) / 100;
}

const r2 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

function peers(top: Market[], vols: Map<string, number | null>) {
  return {
    m: [
      { k: "year", label: "Change over a year", move: true, v: top.map((m) => r2(m.price_change_percentage_1y_in_currency)) },
      { k: "fromAth", label: "Below its record", move: true, v: top.map((m) => r2(m.ath_change_percentage)) },
      { k: "vol", label: "Volatility, a year", move: false, v: top.map((m) => vols.get(m.id) ?? null) },
      { k: "turn", label: "Turnover, a day", move: false, v: top.map((m) => (m.market_cap ? r2((m.total_volume / m.market_cap) * 100) : null)) },
      { k: "issued", label: "Supply issued", move: false, v: top.map((m) => (m.max_supply ? r2((m.circulating_supply / m.max_supply) * 100) : null)) },
    ],
    names: top.map((m) => m.name),
  };
}

/** A network chart in the page's format: every `step` days back from the last day there is data. */
function onchainChart(byDay: Map<string, number>, t0: string, step: number, metric: string) {
  const days = [...byDay.keys()].sort();
  if (!days.length) return null;
  const end = T(days.at(-1)!);
  const count = Math.ceil((end - T(t0)) / DAY / step) + 0;
  const first = end - (count - 1) * step * DAY;
  const v: (number | null)[] = [];
  for (let k = 0; k < count; k++) {
    const x = byDay.get(iso(first + k * step * DAY));
    v.push(x == null ? null : Number(x.toPrecision(4)));
  }
  return { t0: iso(first), step, fmt: "k", y0: metric === "SplyCur" ? null : 0, s: [{ v, label: "now" }] };
}

/** Within one section of the page. */
function inSection(html: string, id: string, f: (s: string) => string) {
  const re = new RegExp(`<section aria-labelledby="${id}">[\\s\\S]*?</section>`);
  return html.replace(re, (s) => f(s));
}
const sub = (s: string, re: RegExp, to: string) => s.replace(re, () => to);

const exMoney = (v: number) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}bn` : `$${Math.round(v / 1e6)}m`);

const readOld = (slug: string) => JSON.parse(readFileSync(pageFile(slug), "utf8").match(DATA)![2]);

/** Price history: Coin Metrics daily closes from the page's own start, or CoinGecko's last year. */
async function history(slug: string, live: Live): Promise<H.Series> {
  const c = COINS[slug];
  const lc = live.m[slug];
  if (!lc) throw new Error("not in the market data");
  const today = iso(live.t);
  if (c.cm) {
    const start = readOld(slug).start;
    const r = await coinMetrics(c.cm, ["PriceUSD"], start);
    const got = [...r.PriceUSD.keys()].sort().at(-1);
    if (!got) throw new Error("no Coin Metrics closes");
    if (got < iso(T(today) - DAY)) console.log(`  ${slug}: Coin Metrics closes end ${got}, carried to yesterday`);
    return series(r.PriceUSD, start, today, lc.px);
  }
  const y = await cgYear(slug);
  return series(y.byDay, iso(T(today) - 364 * DAY), today, lc.px);
}

async function buildPage(slug: string, s: H.Series, ctx: { live: Live; btc: H.Series; top: Market[]; peerSet: ReturnType<typeof peers> }) {
  const c = COINS[slug];
  const file = pageFile(slug);
  let html = readFileSync(file, "utf8");
  const old = JSON.parse(html.match(DATA)![2]);
  const lc = ctx.live.m[slug];
  const today = iso(ctx.live.t);
  const btc = ctx.btc;
  const charts: Record<string, unknown> = H.charts(s, btc, c.name);
  if (c.onchain?.length && c.cm) {
    const t0 = (old.charts?.[c.onchain[0]]?.t0 as string) ?? s.start;
    const r = await coinMetrics(c.cm, c.onchain, t0);
    for (const m of c.onchain) {
      const ch = onchainChart(r[m], old.charts?.[m]?.t0 ?? t0, H.chartStep(s.p.length), m);
      if (ch) charts[m] = ch;
    }
  }
  const j = {
    name: c.name,
    t: ctx.live.t, // when its figures were fetched
    start: s.start,
    p: s.p,
    now: [today, lc.px],
    halvings: [],
    fallCut: 0.5,
    charts,
    peers: { me: ctx.top.findIndex((m) => m.id === slug), ...ctx.peerSet },
    bins: H.histogram(s),
  };
  html = html.replace(DATA, (_, a, _b, z) => a + asJsonScript(j) + z);

  // The sections worked out from the history.
  const since = monthName(s.start);
  const body = (h: string) => h.replace(/\b(since|Since) [A-Z][a-z]{2} \d{4}\b/g, (_, w) => `${w} ${since}`);
  html = inSection(html, "cp-h", body);
  html = inSection(html, "cr-h", (x) => sub(x, /<table class="cs-tab cc-ret">[\s\S]*?<\/table>/, `<table class="cs-tab cc-ret">${H.returnsRows(s, H.alignBtc(s, btc), c.name)}</table>`));
  const table = (cls: string, rows: string) => (x: string) =>
    x.replace(new RegExp(`(<table class="${cls}"><thead>[\\s\\S]*?</thead>)<tbody>[\\s\\S]*?</tbody>`), (_, h) => h + rows);
  html = inSection(html, "cm-h", (x) => table("cc-cal", H.monthsRows(s))(body(x)));
  html = inSection(html, "cd-h", (x) => sub(body(x), /<div class="cc-days">[\s\S]*?<\/ol><\/div><\/div>/, H.biggestDays(s)));
  html = inSection(html, "ch-h", (x) => sub(body(x), /<p class="co-read">[^<]*<\/p>/, `<p class="co-read">${H.movesRead(s, c.name)}</p>`));
  html = inSection(html, "ci-h", table("cs-tab cc-inv", H.investRows(s)));
  html = inSection(html, "cf-h", table("cs-tab cc-falls", H.fallsRows(s)));
  const st = stamp(ctx.live.t);
  html = inSection(html, "co-h", (x) => x.replace(/<p class="co-src">CoinGecko, [^;]*;/, () => `<p class="co-src">CoinGecko, ${st};`));

  if (c.exchanges) {
    const ex = await cgExchanges(slug);
    if (ex.rows.length) {
      const rows = ex.rows.map(([n, pair, v]) => `<tr><th scope="row">${esc(n)}</th><td>${esc(pair.slice(0, 24))}</td><td>${exMoney(v)}</td><td>${((v / ex.total) * 100).toFixed(1)}%</td></tr>`).join("");
      html = inSection(html, "ct-h", (x) =>
        x.replace(/(<table class="cs-tab"><thead>[\s\S]*?<\/thead>)<tbody>[\s\S]*?<\/tbody>/, (_, h) => `${h}<tbody>${rows}</tbody>`)
          .replace(/<p class="co-src">CoinGecko, [^.]*UTC\./, () => `<p class="co-src">CoinGecko, ${st}.`),
      );
    }
  }

  html = applyLive(html, slug, ctx.live, !!c.stable);
  writeFileSync(file, html);
}

export async function buildCrypto(only?: string[]) {
  const slugs = only?.length ? only : Object.keys(COINS);
  const t = Date.now();
  const { top, byId, total } = await markets(Object.keys(COINS));
  const btcM = byId.get("bitcoin")!;
  const live: Live = { t, total, btcIssued: (btcM.circulating_supply / 21e6) * 100, m: Object.fromEntries([...byId].map(([k, v]) => [k, liveCoin(v)])) };
  const today = iso(t);
  const b = await coinMetrics("btc", ["PriceUSD"], "2010-07-18");
  const btc = series(b.PriceUSD, "2010-07-18", today, btcM.current_price);

  // Volatility for every coin in the hundred: ours come from the page builds below; Bitcoin's
  // from its own history; any other coin from a year of CoinGecko prices.
  const vols = new Map<string, number | null>([["bitcoin", yearVol(btc)]]);
  const others = top.filter((m) => m.id !== "bitcoin" && !COINS[m.id]);
  for (const m of others) {
    try {
      const y = await cgYear(m.id);
      vols.set(m.id, yearVol({ start: y.start, p: y.p }));
    } catch {
      vols.set(m.id, null);
    }
  }
  // Every coin page's history first (all are among the hundred, so the comparison needs them all),
  // then the pages. A coin left out of this run uses the closes on its page.
  const hist = new Map<string, H.Series>();
  for (const slug of Object.keys(COINS)) {
    try {
      const s = slugs.includes(slug) ? await history(slug, live) : readOld(slug);
      hist.set(slug, s);
      vols.set(slug, yearVol(s));
    } catch (e) {
      console.log(`FAIL  crypto/${slug} history: ${(e as Error).message}`);
      try {
        vols.set(slug, yearVol(readOld(slug)));
      } catch {}
    }
  }
  const peerSet = peers(top, vols);

  let ok = 0;
  for (const slug of slugs) {
    if (!COINS[slug]) {
      console.log(`skip  ${slug}: not a coin page`);
      continue;
    }
    const t0 = performance.now();
    try {
      const s = hist.get(slug);
      if (!s) continue;
      await buildPage(slug, s, { live, btc, top, peerSet });
      ok++;
      console.log(`ok    crypto/${slug} (${Math.round(performance.now() - t0)} ms)`);
    } catch (e) {
      console.log(`FAIL  crypto/${slug}: ${(e as Error).message}`);
    }
  }
  console.log(`${ok} of ${slugs.length} coin pages rebuilt`);
  return { ok, live };
}

if (import.meta.main) {
  const { ok } = await buildCrypto(process.argv.slice(2));
  if (!ok) process.exit(1);
}
