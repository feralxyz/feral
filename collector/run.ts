// Runs the collectors and writes their figures into the pages.
//   bun run collect                 every source
//   bun run collect positioning     only the named sources
// A source that fails keeps its last good figures, with their own date.

import { load, save, type Saved, type Source } from "./lib";
import { renderHf } from "./render-hf";
import { attention } from "./sources/attention";
import { insiders } from "./sources/insiders";
import { jets } from "./sources/jets";
import { orbit } from "./sources/orbit";
import { positioning } from "./sources/positioning";
import { power } from "./sources/power";
import { predictions } from "./sources/predictions";
import { ships } from "./sources/ships";

const SOURCES: Source[] = [ships, orbit, jets, attention, predictions, positioning, insiders, power];

const wanted = process.argv.slice(2);
const run = wanted.length ? SOURCES.filter((s) => wanted.includes(s.name)) : SOURCES;
if (wanted.length && run.length !== wanted.length) {
  console.error(`unknown source(s); available: ${SOURCES.map((s) => s.name).join(", ")}`);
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
process.exit(failed ? 1 : 0);
