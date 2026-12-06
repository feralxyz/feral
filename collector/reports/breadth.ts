// Adds a session to the watchlist breadth dashboard (dashboards/watchlist-breadth/): its data
// (dd-data, [date, advancers, decliners, unchanged]), the Latest box and the dates.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const F = join(import.meta.dir, "..", "..", "dashboards", "watchlist-breadth", "index.html");
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const signed = (v: number, dp = 0) => `<span class="mv mv--${v < 0 ? "down" : "up"}">${v < 0 ? "−" : v > 0 ? "+" : ""}${Math.abs(v).toFixed(dp)}</span>`;

export function addBreadth(date: string, [up, dn, flat]: [number, number, number]) {
  let h = readFileSync(F, "utf8");
  const m = h.match(/(<script type="application\/json" id="dd-data">)([\s\S]*?)(<\/script>)/);
  if (!m) throw new Error("watchlist breadth: no dd-data");
  const data = JSON.parse(m[2]);
  data.sessions = data.sessions.filter((s: any[]) => s[0] !== date);
  data.sessions.push([date, up, dn, flat]);
  data.sessions.sort((a: any[], b: any[]) => a[0].localeCompare(b[0]));
  const last = data.sessions[data.sessions.length - 1];
  const l20 = data.sessions.slice(-20), avg = l20.reduce((s: number, x: any[]) => s + x[1] - x[2], 0) / l20.length;
  const n = last[1] + last[2] + last[3];
  const dm = short(last[0]).replace(/ \d{4}$/, "");
  h = h.replace(m[0], () => m[1] + JSON.stringify(data) + m[3]);
  const kpi = `<ul class="kpi"><li class="kpi__item"><span class="kpi__name">Advancers</span><span class="kpi__level">${last[1]}</span><span class="kpi__chg">${dm}</span></li><li class="kpi__item"><span class="kpi__name">Decliners</span><span class="kpi__level">${last[2]}</span><span class="kpi__chg">${dm}</span></li><li class="kpi__item"><span class="kpi__name">Net</span><span class="kpi__level">${signed(last[1] - last[2])}</span><span class="kpi__chg">${dm}</span></li><li class="kpi__item"><span class="kpi__name">Net, 20-session average</span><span class="kpi__level">${signed(avg, 1)}</span><span class="kpi__chg">of ${n} stocks</span></li></ul><p class="report__src">Feral watchlist, Yahoo Finance, ${short(last[0])}.</p>`;
  h = h.replace(/<ul class="kpi">[\s\S]*?<p class="report__src">[^<]*<\/p>/, () => kpi);
  // other "as of" dates on the page (the header's date line)
  h = h.replace(/(<main [^>]*data-asof=")[^"]*"/, (_, a) => `${a}${short(last[0])}"`);
  writeFileSync(F, h);
}
