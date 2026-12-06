// The Trading Simulator's five-minute bars: public/assets/simdata-intra-<market>.js, from Yahoo
// Finance's free chart API (no key). Yahoo keeps 60 days of five-minute bars, so each run adds
// the new sessions to the ones already in the file and history builds up from there.
// Only New York's regular session (9:30 to 15:55 bar starts) is kept. Run: bun collector/sim/intraday.ts

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getJson } from "../lib";

const ROOT = join(import.meta.dir, "..", "..");
const PAGE = join(ROOT, "simulators", "trading-simulator", "index.html");
const MARKETS: Record<string, string> = {
  sp500: "^GSPC",
  nasdaq: "^IXIC",
  dow: "^DJI",
  russell: "^RUT",
  gold: "GC=F",
  oil: "CL=F",
  eurusd: "EURUSD=X",
  bitcoin: "BTC-USD",
};
const SCALE: Record<string, number> = { eurusd: 100000 };

type Bars = Map<number, [number, number, number, number, number]>; // unix s -> o h l c v

const nyParts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
function ny(ts: number) {
  const p: Record<string, string> = {};
  for (const x of nyParts.formatToParts(new Date(ts * 1000))) p[x.type] = x.value;
  return { day: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute, wd: p.weekday };
}
const inSession = (ts: number) => {
  const t = ny(ts);
  return t.wd !== "Sat" && t.wd !== "Sun" && t.min >= 570 && t.min <= 955;
};

/** The bars already published, so sessions older than Yahoo's 60 days are kept. */
function readOld(key: string): Bars {
  const f = join(ROOT, "public", "assets", `simdata-intra-${key}.js`);
  const out: Bars = new Map();
  if (!existsSync(f)) return out;
  const s = readFileSync(f, "utf8");
  const d = JSON.parse(s.slice(s.indexOf("]=") + 2).replace(/;\s*$/, ""));
  const c = d.c.split(","), o = d.o.split(","), h = d.h.split(","), l = d.l.split(","), v = d.v.split(","), dt = d.dt ? d.dt.split(",") : [];
  let t = d.first;
  for (let i = 0; i < c.length; i++) {
    if (i) t += +dt[i - 1] * 60;
    const cl = +c[i];
    out.set(t, [(cl + +o[i]) / d.scale, (cl + +h[i]) / d.scale, (cl + +l[i]) / d.scale, cl / d.scale, +v[i] * d.vscale]);
  }
  return out;
}

async function fetchBars(sym: string): Promise<Bars> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=5m&range=60d`;
  const r = await getJson<{ chart: { result: { timestamp?: number[]; indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] } }[] | null } }>(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  const res = r.chart.result?.[0];
  if (!res?.timestamp) throw new Error(`Yahoo ${sym}: no data`);
  const q = res.indicators.quote[0];
  const out: Bars = new Map();
  res.timestamp.forEach((ts, i) => {
    const [o, h, l, c] = [q.open[i], q.high[i], q.low[i], q.close[i]];
    if (o == null || h == null || l == null || c == null || !inSession(ts)) return;
    out.set(ts, [o, h, l, c, q.volume[i] ?? 0]);
  });
  // Today's session only once it is over.
  const now = Math.floor(Date.now() / 1000), today = ny(now);
  if (today.min < 965) for (const ts of [...out.keys()]) if (ny(ts).day === today.day) out.delete(ts);
  return out;
}

function encode(set: string, bars: Bars, scale: number) {
  const ts = [...bars.keys()].sort((a, b) => a - b);
  const vols = ts.map((t) => bars.get(t)![4]).filter((v) => v > 0).sort((a, b) => a - b);
  const med = vols.length ? vols[vols.length >> 1] : 0;
  const vscale = med >= 1000 ? 10 ** (Math.floor(Math.log10(med)) - 2) : 1;
  const c: number[] = [], o: number[] = [], h: number[] = [], l: number[] = [], v: number[] = [], dt: number[] = [];
  ts.forEach((t, i) => {
    const [bo, bh, bl, bc, bv] = bars.get(t)!;
    const ci = Math.round(bc * scale);
    c.push(ci); o.push(Math.round(bo * scale) - ci); h.push(Math.round(bh * scale) - ci); l.push(Math.round(bl * scale) - ci);
    v.push(Math.round(bv / vscale));
    if (i) dt.push((t - ts[i - 1]) / 60);
  });
  const data = { first: ts[0], scale, vscale, c: c.join(","), o: o.join(","), h: h.join(","), l: l.join(","), v: v.join(","), dt: dt.join(",") };
  return { js: `(window.FERAL_SIMDATA=window.FERAL_SIMDATA||{})[${JSON.stringify(set)}]=${JSON.stringify(data)};\n`, first: ny(ts[0]).day, last: ny(ts[ts.length - 1]).day };
}

let page = readFileSync(PAGE, "utf8");
let failed = 0;
for (const [key, sym] of Object.entries(MARKETS)) {
  try {
    const bars = readOld(key);
    for (const [t, b] of await fetchBars(sym)) bars.set(t, b);
    if (!bars.size) throw new Error("no bars");
    const set = `intra-${key}`;
    const { js, first, last } = encode(set, bars, SCALE[key] ?? 100);
    writeFileSync(join(ROOT, "public", "assets", `simdata-intra-${key}.js`), js);
    const v = createHash("sha1").update(js).digest("hex").slice(0, 10);
    page = page.replace(new RegExp(`"file":"simdata-intra-${key}\\.js\\?v=[0-9a-f]+","set":"${set}","first":"[^"]*","last":"[^"]*"`), `"file":"simdata-intra-${key}.js?v=${v}","set":"${set}","first":"${first}","last":"${last}"`);
    console.log(`${key}: ${bars.size} bars, ${first} to ${last}, ${(js.length / 1024).toFixed(0)} KB`);
  } catch (e) {
    failed++;
    console.log(`${key}: kept as it was (${(e as Error).message})`);
  }
  await Bun.sleep(400);
}
writeFileSync(PAGE, page);
if (failed === Object.keys(MARKETS).length) process.exit(1);
