// Runs the collectors and writes their figures into the pages.
//   bun run collect                 every source
//   bun run collect positioning     only the named sources
// A source that fails keeps its last good figures, with their own date.

import { readFileSync } from "node:fs";
import { collectCryptoLive } from "./crypto/collect-live";
import { runCx } from "./cx/run-cx";
import { PAGE_BUILDERS } from "./page-builders";
import { pageKvEntries, runPages } from "./pages";
import { runDetails, writeKvBulk, type Detail } from "./detail";
import { attentionDetail } from "./details/attention";
import { positioningDetail } from "./details/positioning";
import { insidersDetail } from "./details/insiders";
import { jetsDetail } from "./details/jets";
import { orbitDetail } from "./details/orbit";
import { powerDetail } from "./details/power";
import { predictionsDetail } from "./details/predictions";
import { shipsDetail } from "./details/ships";
import { load, save, type Saved, type Source } from "./lib";
import { renderHf, TILES_FILE } from "./render-hf";
import { attention } from "./sources/attention";
import { insiders } from "./sources/insiders";
import { jets } from "./sources/jets";
import { orbit } from "./sources/orbit";
import { positioning } from "./sources/positioning";
import { power } from "./sources/power";
import { predictions } from "./sources/predictions";
import { ships } from "./sources/ships";

const SOURCES: Source[] = [ships, orbit, jets, attention, predictions, positioning, insiders, power];
const DETAILS: Detail[] = [powerDetail, attentionDetail, positioningDetail, predictionsDetail, orbitDetail, jetsDetail, insidersDetail, shipsDetail];

// "power" runs that tile; "detail:power" rebuilds that page's data now; "crypto" the coin pages' live figures.
const wanted = process.argv.slice(2);
const run = wanted.length ? SOURCES.filter((s) => wanted.includes(s.name)) : SOURCES;
const forced = DETAILS.filter((d) => wanted.includes(`detail:${d.name}`));
const forcedPages = PAGE_BUILDERS.filter((b) => wanted.includes(`page:${b.key}`));
const crypto = !wanted.length || wanted.includes("crypto");
if (wanted.length && run.length + forced.length + forcedPages.length + (crypto ? 1 : 0) + (wanted.includes("cx") ? 1 : 0) !== wanted.length) {
  console.error(`unknown name(s); available: ${SOURCES.map((s) => s.name).join(", ")}, ${DETAILS.map((d) => `detail:${d.name}`).join(", ")}, ${PAGE_BUILDERS.map((b) => `page:${b.key}`).join(", ")}, crypto, cx`);
  process.exit(1);
}

let failed = 0;
for (const src of run) {
  const t0 = performance.now();
  try {
    const r = await src.collect();
    save(src.name, { ...r, readAt: new Date().toISOString(), source: src.name });
    console.log(`ok    ${src.name.padEnd(12)} ${r.tile.value} ${r.tile.caption} (as of ${r.asof}, ${Math.round(performance.now() - t0)} ms)`);
  } catch (err) {
    failed++;
    const prev = load(src.name);
    console.warn(`FAIL  ${src.name.padEnd(12)} ${(err as Error).message}${prev ? ` (keeping figures as of ${prev.asof})` : ""}`);
  }
}

const saved: Record<string, Saved> = {};
for (const src of SOURCES) {
  const s = load(src.name);
  if (s) saved[src.name] = s;
}
const written = renderHf(saved);
console.log(`hedge-fund-data/index.html: ${written.length ? written.join(", ") : "nothing"} updated`);

// Detail pages: all of them (each on its own schedule) on a full run, else only the forced ones.
failed += await runDetails(wanted.length ? forced : DETAILS, forced.length > 0);
// Coin pages: the live market figures.
const extra: { key: string; value: string }[] = [];
if (crypto) {
  const t0 = performance.now();
  try {
    extra.push({ key: "crypto:live", value: await collectCryptoLive() });
    console.log(`ok    crypto:live (${Math.round(performance.now() - t0)} ms)`);
  } catch (err) {
    failed++;
    console.warn(`FAIL  crypto:live ${(err as Error).message}`);
  }
}

// Live markets' Connections data (every 3 hours).
if (!wanted.length || wanted.includes("cx")) {
  try {
    const cx = await runCx();
    if (cx) extra.push(cx);
    console.log(`ok    cx ${cx ? "updated" : "not due or unchanged"}`);
  } catch (err) {
    failed++;
    console.warn(`FAIL  cx ${(err as Error).message}`);
  }
}

// Pages patched with fresh parts (each on its own schedule on a full run).
failed += await runPages(wanted.length ? forcedPages : PAGE_BUILDERS, forcedPages.length > 0);
extra.push(...pageKvEntries(PAGE_BUILDERS));

const bulk = writeKvBulk(readFileSync(TILES_FILE, "utf8"), DETAILS.map((d) => d.name), extra);
console.log(`kv upload list: ${bulk.keys.join(", ")}`);
process.exit(failed ? 1 : 0);
