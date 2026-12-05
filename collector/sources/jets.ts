// Business jets in the air right now, from OpenSky Network's live state vectors (no account).
// OpenSky's feed has no aircraft type, so a list of business-jet transponder codes (icao24) is
// built from the OpenSky and ADS-B Exchange aircraft databases and refreshed every 30 days
// (collector/data/bizjet-types.json).

import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { DATA_DIR, getJson, type Source } from "../lib";

const DB_URL = "https://opensky-network.org/datasets/metadata/aircraftDatabase.csv";
const ADSBX_DB_URL = "https://downloads.adsbexchange.com/downloads/basic-ac-db.json.gz";
/** { icao24: type designator } of every business jet in the database. */
const LIST = join(DATA_DIR, "bizjet-types.json");
const MAX_AGE_DAYS = 30;
/** The last live feed, kept for the Jets page (OpenSky allows anonymous users ~100 world reads a day). */
export const STATES_FILE = join(DATA_DIR, "opensky-states.json");

/** ICAO type designators of business jets. */
const TYPES = new Set([
  // Gulfstream
  "GLF2", "GLF3", "GLF4", "GLF5", "GLF6", "GLF7", "GA5C", "GA6C", "GA7C", "GA8C", "G150", "G280", "GALX", "ASTR",
  // Bombardier
  "GL5T", "GLEX", "GL7T", "GL8T", "CL30", "CL35", "CL60", "LJ31", "LJ35", "LJ40", "LJ45", "LJ55", "LJ60", "LJ70", "LJ75",
  // Cessna Citation
  "C500", "C501", "C510", "C525", "C25A", "C25B", "C25C", "C25M", "C550", "C551", "C55B", "C560", "C56X", "C650",
  "C680", "C68A", "C700", "C750",
  // Dassault Falcon
  "FA10", "FA20", "F2TH", "FA50", "F900", "FA7X", "FA8X", "FA6X",
  // Embraer, Hawker, Pilatus, HondaJet, others
  "E35L", "E50P", "E55P", "E545", "E550", "LEGA", "H25A", "H25B", "H25C", "HA4T", "PRM1", "BE40", "PC24", "HDJT", "SF50", "EA50",
  "GLEX", "BCS1",
]);

/** Bounding boxes, checked in order: [name, west, south, east, north]. */
const REGIONS: [string, number, number, number, number][] = [
  ["North America", -170, 15, -50, 75],
  ["Europe", -25, 35, 45, 72],
  ["Middle East", 25, 12, 63, 42],
  ["Asia", 63, -10, 150, 60],
  ["Latin America", -120, -56, -30, 15],
  ["Africa", -20, -36, 52, 35],
  ["Oceania", 110, -50, 180, -10],
];

/** Split one CSV line with quoted fields. */
function cells(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") out.push(cur), (cur = "");
    else cur += c;
  }
  out.push(cur);
  return out;
}

export async function bizjetTypes(): Promise<Map<string, string>> {
  const fresh = existsSync(LIST) && Date.now() - statSync(LIST).mtimeMs < MAX_AGE_DAYS * 864e5;
  if (!fresh) {
    try {
      const types: Record<string, string> = {};
      // OpenSky's database first, then ADS-B Exchange's (newer, knows more types) on top.
      try {
        console.log("  jets: downloading OpenSky aircraft database (~95 MB)...");
        const res = await fetch(DB_URL, { headers: { "User-Agent": "feral-local-collector/0.1" }, signal: AbortSignal.timeout(600_000) });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const lines = (await res.text()).split("\n");
        const head = cells(lines[0]);
        const iIcao = head.indexOf("icao24");
        const iType = head.indexOf("typecode");
        if (iIcao < 0 || iType < 0) throw new Error("columns icao24/typecode not found");
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i];
          if (!line) continue;
          const c = cells(line);
          const type = c[iType]?.trim().toUpperCase();
          if (TYPES.has(type) && c[iIcao]) types[c[iIcao].trim().toLowerCase()] = type;
        }
      } catch (err) {
        console.warn(`  jets: OpenSky aircraft database: ${(err as Error).message}`);
      }
      try {
        console.log("  jets: downloading ADS-B Exchange aircraft database (~16 MB)...");
        const res = await fetch(ADSBX_DB_URL, { signal: AbortSignal.timeout(600_000) });
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const text = gunzipSync(Buffer.from(await res.arrayBuffer())).toString("utf8");
        for (const line of text.split("\n")) {
          if (!line) continue;
          const r = JSON.parse(line) as { icao?: string; icaotype?: string | null };
          if (r.icao && r.icaotype && TYPES.has(r.icaotype)) types[r.icao.toLowerCase()] = r.icaotype;
        }
      } catch (err) {
        console.warn(`  jets: ADS-B Exchange aircraft database: ${(err as Error).message}`);
      }
      const n = Object.keys(types).length;
      if (n < 5000) throw new Error(`aircraft database: only ${n} business jets found`);
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(LIST, JSON.stringify(types));
      console.log(`  jets: ${n} business jets listed`);
    } catch (err) {
      if (!existsSync(LIST)) throw err;
      console.warn(`  jets: could not refresh the business-jet list (${(err as Error).message}); using the old one`);
    }
  }
  return new Map(Object.entries(JSON.parse(readFileSync(LIST, "utf8")) as Record<string, string>));
}

export const jets: Source = {
  name: "jets",
  async collect() {
    const codes = await bizjetTypes();
    const r = await getJson<{ time: number; states: (string | number | boolean | null)[][] | null }>(
      "https://opensky-network.org/api/states/all",
    );
    const states = r.states ?? [];
    if (states.length < 1000) throw new Error(`OpenSky: only ${states.length} aircraft in the feed`);
    writeFileSync(STATES_FILE, JSON.stringify(r));

    const byRegion = new Map<string, number>(REGIONS.map(([n]) => [n, 0]));
    let other = 0;
    let total = 0;
    for (const s of states) {
      const icao = String(s[0] ?? "").toLowerCase();
      const lon = s[5] as number | null;
      const lat = s[6] as number | null;
      if (!codes.has(icao) || s[8] === true || lon == null || lat == null) continue;
      total++;
      const reg = REGIONS.find(([, w, so, e, n]) => lon >= w && lon <= e && lat >= so && lat <= n);
      if (reg) byRegion.set(reg[0], (byRegion.get(reg[0]) ?? 0) + 1);
      else other++;
    }
    const regions = [...byRegion].sort((a, b) => b[1] - a[1]);

    return {
      asof: new Date(r.time * 1000).toISOString(),
      tile: {
        value: total.toLocaleString("en-US"),
        caption: "business jets heard now",
        title: `Business jets airborne by region, now: ${regions.map(([n, c]) => `${n} ${c}`).join(", ")}`,
        chart: ["bars", regions.map(([, c]) => c)],
      },
      detail: { aircraftInFeed: states.length, listed: codes.size, regions: Object.fromEntries(regions), other },
    };
  },
};
