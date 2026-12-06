// Points the site at a Supabase project, and copies the market generator into the league function:
//   bun collector/supabase-config.ts https://<ref>.supabase.co sb_publishable_...
//   bun collector/supabase-config.ts            only copies the generator (and shows the project in use)
// The URL and the publishable key are public by design (they ship in the pages); the service role key
// and LEAGUE_SECRET never leave Supabase. See supabase/README.md.

import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const PAGES: [string, string, string][] = [
  ["account/index.html", "data-api", "data-key"],
  ["leagues/index.html", "data-league-api", "data-league-key"],
  ["simulators/trading-simulator/index.html", "data-league-api", "data-league-key"],
];

copyFileSync(join(ROOT, "public/assets/js/session-gen.js"), join(ROOT, "supabase/functions/league/gen.js"));
console.log("supabase/functions/league/gen.js: copied from public/assets/js/session-gen.js");

const [url, key] = process.argv.slice(2);
if (url && !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) throw new Error(`not a Supabase project URL: ${url}`);
if (key && !/^sb_publishable_[\w-]+$/.test(key)) throw new Error("give the publishable key (sb_publishable_...), never the secret or service role key");

for (const [file, a, k] of PAGES) {
  const f = join(ROOT, file);
  let h = readFileSync(f, "utf8");
  const was = h.match(new RegExp(`${a}="([^"]*)"`))?.[1];
  if (url && key) {
    h = h.replace(new RegExp(`${a}="[^"]*"`), `${a}="${url}"`).replace(new RegExp(`${k}="[^"]*"`), `${k}="${key}"`);
    writeFileSync(f, h);
    console.log(`${file}: ${was} -> ${url}`);
  } else console.log(`${file}: ${was}`);
}
