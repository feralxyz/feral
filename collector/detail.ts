// Detail pages: the data behind each Hedge Fund Data page (window.HFDATA in its data.js).
// Each builder starts from the page's last data and refreshes the parts its sources supply,
// so history it can't fetch again (and parts with no free source) carries forward.
// The first base is the copied snapshot in public/hedge-fund-data/<name>/data.js.
//
// Results go to collector/data/details/<name>.json. They reach the pages:
//   online: as KV keys "detail:<name>", served by functions/hedge-fund-data/_middleware.ts
//   locally: served by the dev server (vite.config.js)

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, ROOT } from "./lib";

export interface Detail {
  /** Page folder, e.g. "power". */
  name: string;
  /** Minimum time between rebuilds; runs in between skip it. */
  everyMs: number;
  build(prev: any): Promise<any>;
}

export const DETAIL_DIR = join(DATA_DIR, "details");
const STATE = join(DETAIL_DIR, "_state.json");

interface State {
  [name: string]: { builtAt?: string; uploadedHash?: string; pendingHash?: string };
}

function readState(): State {
  return existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
}

export function detailFile(name: string) {
  return join(DETAIL_DIR, `${name}.json`);
}

/** Last built data, or the copied snapshot. */
export function loadDetail(name: string): any {
  const own = detailFile(name);
  if (existsSync(own)) return JSON.parse(readFileSync(own, "utf8"));
  const snap = join(ROOT, "public", "hedge-fund-data", name, "data.js");
  if (!existsSync(snap)) return null;
  const src = readFileSync(snap, "utf8");
  return JSON.parse(src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1));
}

/** What a page loads as its data.js. */
export function asDataJs(data: unknown): string {
  return `window.HFDATA=${JSON.stringify(data)};\n`;
}

export async function runDetails(details: Detail[], force = false): Promise<number> {
  mkdirSync(DETAIL_DIR, { recursive: true });
  const state = readState();
  let failed = 0;
  for (const d of details) {
    const st = (state[d.name] ??= {});
    if (!force && st.builtAt && Date.now() - Date.parse(st.builtAt) < d.everyMs) continue;
    const t0 = performance.now();
    try {
      const data = await d.build(loadDetail(d.name));
      writeFileSync(detailFile(d.name), JSON.stringify(data));
      st.builtAt = new Date().toISOString();
      console.log(`ok    detail:${d.name.padEnd(12)} ${(JSON.stringify(data).length / 1e6).toFixed(2)} MB (${Math.round(performance.now() - t0)} ms)`);
    } catch (err) {
      failed++;
      console.warn(`FAIL  detail:${d.name.padEnd(12)} ${(err as Error).message} (keeping last data)`);
    }
  }
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  return failed;
}

/**
 * Writes collector/data/kv-bulk.json for `wrangler kv bulk put`: the tiles plus every detail
 * page that changed since its last upload (the free plan allows 1,000 writes a day).
 * Call markUploaded() once the upload worked.
 */
export function writeKvBulk(tilesJson: string, names: string[], extra: { key: string; value: string }[] = []): { file: string; keys: string[] } {
  const state = readState();
  const entries = [{ key: "tiles", value: tilesJson }, ...extra];
  for (const n of names) {
    const f = detailFile(n);
    if (!existsSync(f)) continue;
    const value = asDataJs(JSON.parse(readFileSync(f, "utf8")));
    const hash = createHash("sha1").update(value).digest("hex");
    if (state[n]?.uploadedHash === hash) continue;
    entries.push({ key: `detail:${n}`, value });
    (state[n] ??= {}).pendingHash = hash;
  }
  writeFileSync(STATE, JSON.stringify(state, null, 2));
  const file = join(DATA_DIR, "kv-bulk.json");
  writeFileSync(file, JSON.stringify(entries));
  return { file, keys: entries.map((e) => e.key) };
}

export function markUploaded(): void {
  const state = readState();
  for (const s of Object.values(state)) {
    if (s.pendingHash) {
      s.uploadedHash = s.pendingHash;
      delete s.pendingHash;
    }
  }
  writeFileSync(STATE, JSON.stringify(state, null, 2));
}
