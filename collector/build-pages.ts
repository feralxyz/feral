// Writes fresh parts into the page files before the site is built (.github/workflows/deploy.yml).
//   bun collector/build-pages.ts                 every page
//   bun collector/build-pages.ts crypto/prices   some
// A page whose data cannot be fetched keeps the parts it was committed with.

import { PAGE_BUILDERS } from "./page-builders";
import { applyToFile, runPages, savedParts } from "./pages";

const want = process.argv.slice(2);
const builders = want.length ? PAGE_BUILDERS.filter((b) => want.includes(b.key)) : PAGE_BUILDERS;
const failed = await runPages(builders, true);
let ok = 0;
for (const b of builders) {
  const p = savedParts(b.key);
  if (!p) continue;
  applyToFile(b.key, p);
  ok++;
}
console.log(`${ok} of ${builders.length} pages written${failed ? `, ${failed} kept as committed` : ""}`);
