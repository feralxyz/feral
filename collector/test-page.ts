// Checks a page builder against the committed page: every part's markers found, the page's
// layout unchanged (tags and classes; text and numbers may differ), and the text before and after.
//   bun collector/test-page.ts crypto/exchanges [--write]
// --write also writes the patched page (git checkout restores it).

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PAGE_BUILDERS } from "./page-builders";
import { applyParts } from "./patch";

const key = process.argv[2];
const b = PAGE_BUILDERS.find((x) => x.key === key);
if (!b) throw new Error(`no builder ${key}; have ${PAGE_BUILDERS.map((x) => x.key).join(", ")}`);
const root = join(import.meta.dir, "..");
const git = process.platform === "win32" ? "C:/Program Files/Git/cmd/git.exe" : "git";
const old = execFileSync(git, ["-C", root, "show", `HEAD:${key}/index.html`], { encoding: "utf8", maxBuffer: 1e8 });
const p = await b.build();

let missing = 0;
for (const [i, part] of p.parts.entries()) {
  const a = old.indexOf(part.from);
  const ok = a >= 0 && old.indexOf(part.to, a + part.from.length) >= 0;
  const keeps = part.html.includes(part.from) && part.html.includes(part.to);
  if (!ok || !keeps) missing++;
  console.log(`part ${i}: ${ok ? "found" : "MISSING"}${keeps ? "" : " (html drops its markers)"}  ${JSON.stringify(part.from.slice(0, 60))}`);
}
const out = applyParts(old, { ...p, t: Math.max(p.t, 1) });
const skel = (h: string) =>
  h.replace(/<script type="application\/json"[^>]*>[\s\S]*?<\/script>/g, "<script json>").replace(/>[^<]*</g, "><").replace(/(style|data-sp|href|id|width|height|content)="[^"]*"/g, "").replace(/class="(up|down|)"/g, "").replace(/<meta name="feral-data"[^>]*>\n?/, "");
const rowsOut = (h: string) => h.replace(/(<tr[^>]*>(?:(?!<\/tr>)[\s\S])*<\/tr>)+/g, "<rows>").replace(/(<li[^>]*>(?:(?!<\/li>)[\s\S])*<\/li>)+/g, "<items>");
const A = rowsOut(skel(old)), B = rowsOut(skel(out));
console.log(`\nlayout (rows collapsed): ${A === B ? "SAME" : "DIFFERENT"}; parts missing: ${missing}`);
if (A !== B) {
  let i = 0;
  while (A[i] === B[i]) i++;
  console.log(" old:", A.slice(Math.max(0, i - 200), i + 200), "\n new:", B.slice(Math.max(0, i - 200), i + 200));
}
const txt = (h: string) => h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<\/(tr|li|p|div|h2|h3)>/g, " | ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const main = (h: string) => txt(h.slice(h.indexOf("<main"), h.indexOf("</main>")));
const n = Number(process.env.CHARS ?? 1500);
console.log("\nOLD:", main(old).slice(0, n));
console.log("\nNEW:", main(out).slice(0, n));
if (process.argv.includes("--write")) writeFileSync(join(root, key, "index.html"), out);
