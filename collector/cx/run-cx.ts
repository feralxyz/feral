// Builds the Connections data (collector/cx/cx.ts).
//   from collector/run.ts: every 3 hours, saved as collector/data/cx.js and stored in KV as "cx"
//     (served by functions/hedge-fund-data/_middleware.ts) when it changed;
//   `bun collector/cx/run-cx.ts`: now, written into public/hedge-fund-data/cx.js (the deploy build).

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../lib";
import { buildCx, CX_PUBLIC, CX_TEMPLATE, cxJs, parseCx } from "./cx";
import { closeExtras } from "./closes";

const OUT = join(DATA_DIR, "cx.js");
const STATE = join(DATA_DIR, "cx-state.json");
const EVERY = 3 * 3600_000;

export async function makeCx() {
  return cxJs(buildCx(parseCx(readFileSync(CX_TEMPLATE, "utf8")), closeExtras()));
}

/** The KV entry when the file is due and changed, else nothing. */
export async function runCx(): Promise<{ key: string; value: string } | null> {
  const st = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
  if (st.builtAt && Date.now() - st.builtAt < EVERY) return null;
  const js = await makeCx();
  writeFileSync(OUT, js);
  const hash = createHash("sha1").update(js).digest("hex");
  writeFileSync(STATE, JSON.stringify({ builtAt: Date.now(), hash }));
  return st.hash === hash ? null : { key: "cx", value: js };
}

if (import.meta.main) {
  if (!existsSync(join(DATA_DIR, "details", "ships.json"))) {
    console.log("no collector data here: cx.js kept as committed (the site serves the collector's copy from KV)");
    process.exit(0);
  }
  writeFileSync(CX_PUBLIC, await makeCx());
  console.log(`written ${CX_PUBLIC}`);
}
