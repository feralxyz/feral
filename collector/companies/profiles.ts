// Saves each US company page's fundamentals, analysts and peers as /api-cache/<TICKER>.json, the answers
// the online API gives for them (functions/api/[[path]].ts). Yahoo refuses its quoteSummary endpoint to
// Cloudflare's servers, so the API cannot ask it live; this runs where Yahoo answers (GitHub Actions at
// deploy, or this computer) and the copies ship with the site.
//   bun collector/companies/profiles.ts             every company page that uses the API (~900)
//   bun collector/companies/profiles.ts AAPL MSFT   some
// A company Yahoo does not answer for keeps its last copy. Exits with an error if more than half fail.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analystsFrom, fundamentalsFrom, peerRow, SERIES_TYPES, SUMMARY_MODULES } from "../../api/handler";
import { annual, quoteSummary, similar } from "../../api/yahoo";

const ROOT = join(import.meta.dir, "..", "..");
const OUT = join(ROOT, "public", "api-cache");
const TAG = /data-mode="company" data-api="\/api" data-t="([^"]+)"/;

function pageTickers(): string[] {
  const dir = join(ROOT, "companies");
  const out: string[] = [];
  for (const d of readdirSync(dir)) {
    const f = join(dir, d, "index.html");
    if (!existsSync(f)) continue;
    const m = readFileSync(f, "utf8").slice(0, 200_000).match(TAG);
    if (m) out.push(m[1]);
  }
  return [...new Set(out)].sort();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function retry<T>(f: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i + 1 >= tries || (e as { code?: string }).code === "not_found") throw e;
      await sleep(2000 * (i + 1) * (i + 1));
    }
  }
}
async function pool<T>(items: T[], n: number, work: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

interface Got { fundamentals: any; analysts: any; row: ReturnType<typeof peerRow>; similar: string[] }

const args = process.argv.slice(2).map((s) => s.toUpperCase());
const tickers = args.length ? args : pageTickers();
mkdirSync(OUT, { recursive: true });
console.log(`profiles: ${tickers.length} companies`);
const t0 = Date.now();

const got = new Map<string, Got>();
const rows = new Map<string, ReturnType<typeof peerRow> | null>();
let failed = 0, done = 0;
await pool(tickers, 4, async (t) => {
  try {
    const r = await retry(() => quoteSummary(t, [...SUMMARY_MODULES, "recommendationTrend"]));
    if (!r) throw new Error("no company");
    const [series, sim] = await Promise.all([
      retry(() => annual(t, SERIES_TYPES)).catch(() => ({})),
      retry(() => similar(t)).catch(() => [] as string[]),
    ]);
    const row = peerRow(t, r);
    got.set(t, { fundamentals: fundamentalsFrom(t, r, series), analysts: analystsFrom(r), row, similar: sim.filter((s) => s !== t).slice(0, 5) });
    rows.set(t, row);
  } catch (e) {
    failed++;
    console.warn(`  ${t}: ${(e as Error).message}`);
  }
  if (++done % 100 === 0) console.log(`  ${done}/${tickers.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
});

// peers that have no page of their own
const missing = [...new Set([...got.values()].flatMap((g) => g.similar))].filter((s) => !rows.has(s));
console.log(`profiles: ${missing.length} other peers`);
await pool(missing, 4, async (s) => {
  try {
    const r = await retry(() => quoteSummary(s, ["price", "summaryDetail", "defaultKeyStatistics", "financialData"]));
    rows.set(s, r ? peerRow(s, r) : null);
  } catch {
    rows.set(s, null);
  }
});

const asOf = new Date().toISOString();
for (const [t, g] of got) {
  const peers = [g.row, ...g.similar.map((s) => rows.get(s)).filter(Boolean)];
  writeFileSync(join(OUT, `${t}.json`), JSON.stringify({ asOf, fundamentals: g.fundamentals, analysts: g.analysts, peers: { peers } }));
}
console.log(`profiles: ${got.size} saved, ${failed} failed (kept their last copy), ${Math.round((Date.now() - t0) / 1000)} s`);
if (failed > tickers.length / 2) process.exit(1);
