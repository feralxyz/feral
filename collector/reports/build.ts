// Writes the close note and the FX daily analysis for the latest US session (or the dates given):
//   bun collector/reports/build.ts               the latest closed session, unless its note exists
//   bun collector/reports/build.ts 2026-12-07    that session (rewrites it)
// Run on weekdays after the close by .github/workflows/reports.yml, which commits the pages.
// Also saves a summary for the Connections panel (collector/reports/notes/<date>.json) and adds the
// session to the watchlist breadth dashboard.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compose } from "./compose";
import { buildPack } from "./facts";
import { noteDates, upcoming, writeNote } from "./render";
import { addBreadth } from "./breadth";
import { buildFxNote } from "./fx-note";

export const NOTES = join(import.meta.dir, "notes");

async function one(date?: string) {
  const pack = await buildPack(date);
  if (!date && noteDates().includes(pack.date)) {
    console.log(`note for ${pack.date} exists: nothing to do`);
    return;
  }
  if (!pack.f["^GSPC"] || pack.watch.length < 20) throw new Error(`too little data for ${pack.date}`);
  const note = compose(pack, upcoming(pack.date)) as ReturnType<typeof compose> & { dateLong: string; dShort: string; sentences: string[] };
  writeNote(pack, note);
  mkdirSync(NOTES, { recursive: true });
  writeFileSync(join(NOTES, `${pack.date}.json`), JSON.stringify({ date: pack.date, title: note.title, sentences: note.sentences, mk: note.mk }));
  addBreadth(pack.date, note.breadth);
  console.log(`reports/${pack.date}/: ${note.title}`);
}

const args = process.argv.slice(2).filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
let failed = 0;
for (const d of args.length ? args : [undefined]) {
  // the close note, then the FX analysis for the same session; one failing does not stop the other
  try { await one(d); } catch (e) { failed++; console.error(`close note: ${(e as Error).message}`); }
  try { await buildFxNote(d); } catch (e) { failed++; console.error(`fx analysis: ${(e as Error).message}`); }
}
process.exit(failed ? 1 : 0);
