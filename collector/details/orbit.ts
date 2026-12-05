// From orbit page.
//   t: fires and gas flares seen in the last 24 hours by the VIIRS sensors (NASA FIRMS, near
//      real time): the 4,000 strongest as map points [lon, lat, fire power MW, "HHMM" UTC,
//      D(ay)/N(ight)], the total, and count + summed fire power in each watched region.
//   n: night lights by month; monthly data, kept from the page as it was.

import type { Detail } from "../detail";
import { key, round } from "../lib";

// Suomi NPP (VIIRS_SNPP_NRT) no longer sends data.
const SENSORS = ["VIIRS_NOAA20_NRT", "VIIRS_NOAA21_NRT"];
const POINTS = 4000;

export const orbitDetail: Detail = {
  name: "orbit",
  everyMs: 55 * 60_000,
  async build(prev) {
    if (!prev?.t?.regions) throw new Error("no region list to start from");
    const regions: { key: string; bbox: [number, number, number, number] }[] = prev.t.regions;
    const pts: [number, number, number, string, string][] = [];
    let read = 0;
    for (const sensor of SENSORS) {
      const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${key("FIRMS_MAP_KEY")}/${sensor}/world/1`;
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      const text = await res.text();
      if (!res.ok || !text.startsWith("latitude")) {
        console.warn(`  orbit: ${sensor}: ${res.status} ${text.slice(0, 80).trim()}`);
        continue;
      }
      read++;
      const lines = text.trim().split("\n");
      const h = lines[0].split(",");
      const [iLat, iLon, iFrp, iTime, iDn] = ["latitude", "longitude", "frp", "acq_time", "daynight"].map((c) => h.indexOf(c));
      for (let i = 1; i < lines.length; i++) {
        const c = lines[i].split(",");
        const lat = Number(c[iLat]), lon = Number(c[iLon]), frp = Number(c[iFrp]);
        if (Number.isFinite(lat) && Number.isFinite(lon)) pts.push([lon, lat, Number.isFinite(frp) ? frp : 0, String(Number(c[iTime])), c[iDn]]);
      }
    }
    if (!read || pts.length < 5000) throw new Error(`FIRMS: only ${pts.length} detections from ${read} sensors`);

    const latest: Record<string, { count: number; frp: number }> = {};
    for (const r of regions) {
      const [w, s, e, n] = r.bbox;
      let count = 0, frp = 0;
      for (const p of pts) if (p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n) {
        count++;
        frp += p[2];
      }
      latest[r.key] = { count, frp: Math.round(frp) };
    }
    const points = [...pts].sort((a, b) => b[2] - a[2]).slice(0, POINTS).map((p) => [round(p[0], 4), round(p[1], 4), p[2], p[3], p[4]]);
    return {
      ...prev,
      t: { fetched: new Date().toISOString().replace(/\.\d+Z$/, "Z"), total: pts.length, points, regions, latest },
    };
  },
};
