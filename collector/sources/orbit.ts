// From orbit: fires and other heat sources seen by satellites in the last 24 hours (NASA FIRMS,
// VIIRS on NOAA-20, near real time). Needs a free MAP_KEY in .env as FIRMS_MAP_KEY.
// FIRMS allows 5,000 transactions per 10 minutes; one world query a run is far below that.

import { key, type Source } from "../lib";

const SENSOR = "VIIRS_NOAA20_NRT";

/** [name, west, south, east, north], checked in order. */
const REGIONS: [string, number, number, number, number][] = [
  ["Central Africa", 8, -15, 45, 15],
  ["Southern Africa", 8, -36, 52, -15],
  ["West Africa", -20, 0, 8, 25],
  ["South America", -82, -56, -34, 13],
  ["Central America", -118, 7, -60, 33],
  ["North America", -170, 33, -50, 75],
  ["Southeast Asia", 92, -11, 155, 28],
  ["South Asia", 60, 5, 92, 37],
  ["East Asia", 92, 28, 150, 55],
  ["Russia and Central Asia", 45, 37, 180, 80],
  ["Middle East and North Africa", -20, 12, 60, 42],
  ["Europe", -25, 35, 45, 72],
  ["Australia and Oceania", 110, -50, 180, -11],
];

export const orbit: Source = {
  name: "orbit",
  async collect() {
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key("FIRMS_MAP_KEY")}/${SENSOR}/world/1`;
    const res = await fetch(url, { headers: { "User-Agent": "feral-local-collector/0.1" }, signal: AbortSignal.timeout(120_000) });
    const text = await res.text();
    if (!res.ok || !text.startsWith("latitude")) throw new Error(`FIRMS: ${res.status} ${text.slice(0, 120).trim()}`);

    const lines = text.trim().split("\n");
    const head = lines[0].split(",");
    const iLat = head.indexOf("latitude");
    const iLon = head.indexOf("longitude");
    const iDate = head.indexOf("acq_date");
    const counts = new Map<string, number>(REGIONS.map(([n]) => [n, 0]));
    let other = 0;
    let latest = "";
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split(",");
      const lat = Number(c[iLat]);
      const lon = Number(c[iLon]);
      if (c[iDate] > latest) latest = c[iDate];
      const r = REGIONS.find(([, w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n);
      if (r) counts.set(r[0], (counts.get(r[0]) ?? 0) + 1);
      else other++;
    }
    const total = lines.length - 1;
    if (total < 1000) throw new Error(`FIRMS: only ${total} detections, feed looks incomplete`);
    const regions = [...counts].sort((a, b) => b[1] - a[1]);

    return {
      asof: latest || new Date().toISOString().slice(0, 10),
      tile: {
        value: total.toLocaleString("en-US"),
        caption: "heat detections, 24 h",
        title: "Detections by region, 24 hours",
        chart: ["bars", regions.map(([, n]) => n)],
      },
      detail: { sensor: SENSOR, total, regions: Object.fromEntries(regions), other },
    };
  },
};
