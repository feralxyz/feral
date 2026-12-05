// Pages whose changing parts are rebuilt from fresh data (see collector/patch.ts):
//   - every collector run (30 min), each on its own schedule: saved in collector/data/pages/ and
//     stored in KV as "page:<key>", put in as the page is served (functions/_middleware.ts);
//   - at every deploy (`bun collector/build-pages.ts`): written into the page files themselves.
// The keys a page may be patched under are listed in collector/page-keys.ts.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "./lib";
import { applyParts, type PageParts } from "./patch";

export interface PageBuilder {
  key: string; // e.g. "crypto/prices"
  everyMs: number;
  build(): Promise<PageParts>;
}

const DIR = join(DATA_DIR, "pages");
const STATE = join(DIR, "_state.json");
const ROOT = join(import.meta.dir, "..");
const fileOf = (key: string) => join(DIR, `${key.replace(/\//g, "__")}.json`);
type State = Record<string, { builtAt?: number; uploadedHash?: string; pendingHash?: string }>;
const readState = (): State => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {});
const writeState = (s: State) => writeFileSync(STATE, JSON.stringify(s, null, 2));

export const savedParts = (key: string): PageParts | null => (existsSync(fileOf(key)) ? JSON.parse(readFileSync(fileOf(key), "utf8")) : null);

/** Builds the pages that are due (or all, with force). Returns how many failed. */
export async function runPages(builders: PageBuilder[], force = false): Promise<number> {
  mkdirSync(DIR, { recursive: true });
  const state = readState();
  let failed = 0;
  for (const b of builders) {
    const st = (state[b.key] ??= {});
    if (!force && st.builtAt && Date.now() - st.builtAt < b.everyMs) continue;
    const t0 = performance.now();
    try {
      const p = await b.build();
      writeFileSync(fileOf(b.key), JSON.stringify(p));
      st.builtAt = Date.now();
      console.log(`ok    page:${b.key} ${p.parts.length} parts (${Math.round(performance.now() - t0)} ms)`);
    } catch (e) {
      failed++;
      console.warn(`FAIL  page:${b.key} ${(e as Error).message}`);
    }
  }
  writeState(state);
  return failed;
}

/** KV entries for the pages whose parts changed since they were last uploaded. */
export function pageKvEntries(builders: PageBuilder[]): { key: string; value: string }[] {
  const state = readState();
  const out: { key: string; value: string }[] = [];
  for (const b of builders) {
    const f = fileOf(b.key);
    if (!existsSync(f)) continue;
    const value = readFileSync(f, "utf8");
    const hash = createHash("sha1").update(value).digest("hex");
    if (state[b.key]?.uploadedHash === hash) continue;
    out.push({ key: `page:${b.key}`, value });
    (state[b.key] ??= {}).pendingHash = hash;
  }
  writeState(state);
  return out;
}

export function markPagesUploaded() {
  if (!existsSync(STATE)) return;
  const state = readState();
  for (const s of Object.values(state)) if (s.pendingHash) (s.uploadedHash = s.pendingHash), delete s.pendingHash;
  writeState(state);
}

/** Writes a page's parts into its file (for the deploy build). */
export function applyToFile(key: string, p: PageParts) {
  const f = join(ROOT, key, "index.html");
  const html = readFileSync(f, "utf8");
  writeFileSync(f, applyParts(html, p));
}
