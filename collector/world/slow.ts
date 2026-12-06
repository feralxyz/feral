// Refreshes the world page's slow figures in collector/world/meta.json ("slow"): 10-year yields,
// GDP growth, inflation and unemployment, each from the source it already names:
//   OECD (long-term interest rates, consumer prices, monthly unemployment rate): the latest month
//   World Bank (real GDP growth, consumer price inflation, unemployment): the latest year
//   IMF World Economic Outlook (Taiwan, which the World Bank does not cover): the last full year.
//   The IMF's data API refuses automated requests from some networks; Taiwan then keeps its figures.
// Run at deploy before the pages are built (deploy.yml); a source that fails keeps its figures.
//   bun collector/world/slow.ts

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Fig { v: number; when: string; src: string }
const FILE = join(import.meta.dir, "meta.json");
const meta = JSON.parse(readFileSync(FILE, "utf8"));
const slow = meta.slow as Record<string, Record<string, Fig>>;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const r2 = (v: number) => Number(v.toFixed(2));
const UA = { "User-Agent": "Mozilla/5.0 (compatible; feral-collector)" };

/** Countries whose figure `k` comes from `src`. */
const using = (k: string, src: string) => Object.keys(slow).filter((c) => slow[c][k]?.src === src);
let changed = 0, failed = 0;
function put(c: string, k: string, src: string, v: number, when: string) {
  const old = slow[c][k];
  if (!old || old.src !== src) return;
  if (old.v !== r2(v) || old.when !== when) changed++;
  slow[c][k] = { v: r2(v), when, src };
}

// ---- OECD: one request per measure, CSV, latest month for each country ----
const OECD: [string, string, string, string][] = [
  ["y10", "OECD, long-term interest rates", "OECD.SDD.STES,DSD_STES@DF_FINMARK,", ".M.IRLT.PA....."],
  ["cpi", "OECD, consumer prices", "OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0", ".M.N.CPI.PA._T.N.GY"],
  ["unemp", "OECD, monthly unemployment rate", "OECD.SDD.TPS,DSD_LFS@DF_IALFS_UNE_M,1.0", ".UNE_LF_M...Y._T.Y_GE15..M"],
];
const since = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 7);
for (const [k, src, flow, key] of OECD) {
  const cs = using(k, src);
  if (!cs.length) continue;
  try {
    const r = await fetch(`https://sdmx.oecd.org/public/rest/data/${flow}/${cs.join("+")}${key}?startPeriod=${since}&dimensionAtObservation=AllDimensions`, { headers: { ...UA, Accept: "application/vnd.sdmx.data+csv; charset=utf-8" }, signal: AbortSignal.timeout(90_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const lines = (await r.text()).trim().split(/\r?\n/);
    const head = lines[0].split(",");
    const [ia, it, iv] = ["REF_AREA", "TIME_PERIOD", "OBS_VALUE"].map((n) => head.indexOf(n));
    const best = new Map<string, [string, number]>();
    for (const l of lines.slice(1)) {
      const f = l.split(",");
      const v = Number(f[iv]);
      if (!f[iv] || !Number.isFinite(v)) continue;
      if (!best.has(f[ia]) || f[it] > best.get(f[ia])![0]) best.set(f[ia], [f[it], v]);
    }
    for (const [c, [p, v]] of best) put(c, k, src, v, `${MON[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`);
    console.log(`${src}: ${best.size} of ${cs.length} countries`);
  } catch (e) {
    failed++;
    console.warn(`${src}: kept (${(e as Error).message})`);
  }
  await Bun.sleep(2000); // the OECD allows only a few requests a minute
}

// ---- World Bank: latest non-empty year ----
const WB: [string, string, string][] = [
  ["gdp", "World Bank, real GDP growth", "NY.GDP.MKTP.KD.ZG"],
  ["cpi", "World Bank, consumer price inflation", "FP.CPI.TOTL.ZG"],
  ["unemp", "World Bank, unemployment (national estimate)", "SL.UEM.TOTL.NE.ZS"],
];
for (const [k, src, ind] of WB) {
  const cs = using(k, src);
  if (!cs.length) continue;
  try {
    const r = await fetch(`https://api.worldbank.org/v2/country/${cs.join(";")}/indicator/${ind}?format=json&mrnev=1&per_page=500`, { headers: UA, signal: AbortSignal.timeout(60_000) });
    const j: any = await r.json();
    const rows: any[] = j?.[1] ?? [];
    for (const x of rows) if (x.value != null) put(x.countryiso3code, k, src, +x.value, String(x.date));
    console.log(`${src}: ${rows.length} of ${cs.length} countries`);
  } catch (e) {
    failed++;
    console.warn(`${src}: kept (${(e as Error).message})`);
  }
}

// ---- IMF World Economic Outlook: the last full year (the WEO also carries forecasts) ----
const IMF: [string, string][] = [["gdp", "NGDP_RPCH"], ["cpi", "PCPIPCH"], ["unemp", "LUR"]];
const lastYear = String(new Date().getUTCFullYear() - 1);
for (const [k, ind] of IMF) {
  const src = "IMF, World Economic Outlook";
  const cs = using(k, src);
  if (!cs.length) continue;
  try {
    const r = await fetch(`https://www.imf.org/external/datamapper/api/v1/${ind}/${cs.join("/")}`, { headers: UA, signal: AbortSignal.timeout(60_000) });
    const j: any = await r.json();
    for (const c of cs) {
      const v = j?.values?.[ind]?.[c]?.[lastYear];
      if (v != null) put(c, k, src, +v, lastYear);
    }
    console.log(`${src} ${ind}: ok`);
  } catch (e) {
    failed++;
    console.warn(`${src} ${ind}: kept (${(e as Error).message})`);
  }
}

writeFileSync(FILE, JSON.stringify(meta, null, 1) + "\n");
console.log(`world slow figures: ${changed} changed, ${failed} sources failed`);
