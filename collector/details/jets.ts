// Business jets page, from the OpenSky live feed the Jets tile just read (opensky-states.json).
//   jets:     every business jet heard in the last 6 hours: [lon, lat, type, altitude m, on ground,
//             knots, track, minutes since last heard (0 = in this feed), icao24]
//   others:   every other airborne aircraft, as [lon, lat]
//   by_region airborne aircraft by region; hubnow: business jets at each business airport now
//   samples:  one row per run [time, aircraft, airborne, business jets, of them airborne], 7 days
//   daily:    each day's averages of those, plus jets at each hub

import { existsSync, readFileSync } from "node:fs";
import type { Detail } from "../detail";
import { round } from "../lib";
import { bizjetTypes, STATES_FILE } from "../sources/jets";

type State = (string | number | boolean | null)[];

/** Checked in order: [name, west, south, east, north]. */
const REGIONS: [string, number, number, number, number][] = [
  ["China", 73, 18, 135, 54],
  ["Middle East", 25, 12, 63, 42],
  ["Europe", -25, 35, 45, 72],
  ["North America", -170, 15, -50, 75],
  ["Latin America", -120, -56, -30, 15],
  ["Africa", -20, -36, 52, 35],
  ["Rest of Asia and Oceania", 45, -50, 180, 80],
];
const KEEP_SAMPLES = 7 * 48;
const KEEP_DAYS = 60;
const MAX_AGE_MIN = 360;

function km(a: number, b: number, c: number, d: number) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export const jetsDetail: Detail = {
  name: "jets",
  everyMs: 0,
  async build(prev) {
    if (!existsSync(STATES_FILE)) throw new Error("no OpenSky feed read yet (the Jets tile reads it)");
    const feed = JSON.parse(readFileSync(STATES_FILE, "utf8")) as { time: number; states: State[] };
    if (prev?.time && feed.time <= prev.time) return prev; // nothing new since the last build
    const types = await bizjetTypes();
    const hubs: { code: string; lat: number; lon: number }[] = prev?.hubs ?? [];

    const jets: unknown[] = [];
    const heard = new Set<string>();
    const others: [number, number][] = [];
    const by_region: Record<string, number> = Object.fromEntries([...REGIONS.map(([n]) => [n, 0]), ["Elsewhere", 0]]);
    let airborne = 0, bizAir = 0;
    const hubnow: Record<string, number> = Object.fromEntries(hubs.map((h) => [h.code, 0]));
    for (const s of feed.states) {
      const lon = s[5] as number | null, lat = s[6] as number | null;
      if (lon == null || lat == null) continue;
      const ground = s[8] === true;
      const type = types.get(String(s[0] ?? "").toLowerCase());
      if (!ground) {
        airborne++;
        const r = REGIONS.find(([, w, so, e, n]) => lon >= w && lon <= e && lat >= so && lat <= n);
        by_region[r ? r[0] : "Elsewhere"]++;
      }
      if (!type) {
        if (!ground) others.push([round(lon, 2), round(lat, 2)]);
        continue;
      }
      if (!ground) bizAir++;
      const alt = (s[7] ?? s[13]) as number | null;
      const icao = String(s[0]).toLowerCase();
      heard.add(icao);
      jets.push([round(lon, 3), round(lat, 3), type, alt == null ? null : Math.round(alt), ground,
        s[9] == null ? null : Math.round(Number(s[9]) * 1.94384), s[10] == null ? null : Math.round(Number(s[10])), 0, icao]);
      if (ground || (alt ?? 1e9) < 3000) {
        for (const h of hubs) if (km(lat, lon, h.lat, h.lon) <= 50) hubnow[h.code]++;
      }
    }
    const nowCount = jets.length;
    if (nowCount < 100) throw new Error(`only ${nowCount} business jets in the feed`);
    // Jets heard in earlier runs but not now stay on the map for 6 hours, with the minutes since.
    const mins = prev?.time ? Math.round((feed.time - prev.time) / 60) : 0;
    for (const j of (prev?.jets ?? []) as unknown[][]) {
      const icao = j[8] as string | undefined;
      if (!icao || heard.has(icao)) continue;
      const age = Number(j[7] ?? 0) + mins;
      if (age <= MAX_AGE_MIN) jets.push([...j.slice(0, 7), age, icao]);
    }

    const samples: number[][] = [...(prev?.samples ?? []), [feed.time, feed.states.length, airborne, nowCount, bizAir]].slice(-KEEP_SAMPLES);

    // Running daily averages.
    const daily: Record<string, any> = { ...(prev?.daily ?? {}) };
    const day = new Date(feed.time * 1000).toISOString().slice(0, 10);
    const d = daily[day] ?? { samples: 0, airborne: 0, bizjets: 0, bizjets_airborne: 0, hubs: {} };
    const n = d.samples + 1, avg = (old: number, now: number) => round((old * d.samples + now) / n, 1);
    daily[day] = {
      samples: n,
      airborne: Math.round(avg(d.airborne, airborne)),
      bizjets: Math.round(avg(d.bizjets, nowCount)),
      bizjets_airborne: Math.round(avg(d.bizjets_airborne, bizAir)),
      hubs: Object.fromEntries(hubs.map((h) => [h.code, avg(d.hubs[h.code] ?? 0, hubnow[h.code])])),
    };
    for (const k of Object.keys(daily).sort().slice(0, -KEEP_DAYS)) delete daily[k];

    return { time: feed.time, aircraft: feed.states.length, airborne, by_region, jets, others, hubs, hubnow, daily, samples };
  },
};
