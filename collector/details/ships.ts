// Ships page.
//   PW:  daily transits through the 28 chokepoints (IMF PortWatch, no key), 395 days:
//        t all ships, tk tankers, ct container ships, db dry bulk, gc general cargo.
//        PortWatch publishes about a week late; new days are added as they appear.
//   AIS: live ship positions. There is no free world AIS feed any more (aisstream closed sign-ups),
//        so the last sample is kept as it was.

import type { Detail } from "../detail";
import { getJson } from "../lib";

const URL_ = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query";
const KEEP = 395;
const DAY = 864e5;
const T = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const FIELDS = { t: "n_total", tk: "n_tanker", ct: "n_container", db: "n_dry_bulk", gc: "n_general_cargo" } as const;
type Key = keyof typeof FIELDS;

interface Cp {
  name: string;
  t: (number | null)[];
  tk: (number | null)[];
  ct: (number | null)[];
  db: (number | null)[];
  gc: (number | null)[];
  [k: string]: unknown;
}

async function rows(since: string) {
  const out: Record<string, string | number>[] = [];
  for (let offset = 0; offset < 50_000; offset += 2000) {
    const q = new URLSearchParams({
      where: `date >= DATE '${since}'`,
      outFields: ["portname", "date", ...Object.values(FIELDS)].join(","),
      orderByFields: "date",
      resultOffset: String(offset),
      resultRecordCount: "2000",
      f: "json",
    });
    const r = await getJson<{ features?: { attributes: Record<string, string | number> }[]; exceededTransferLimit?: boolean; error?: { message: string } }>(`${URL_}?${q}`);
    if (r.error) throw new Error(`PortWatch: ${r.error.message}`);
    for (const f of r.features ?? []) out.push(f.attributes);
    if (!r.exceededTransferLimit && (r.features?.length ?? 0) < 2000) break;
  }
  return out;
}

export const shipsDetail: Detail = {
  name: "ships",
  everyMs: 6 * 3600_000,
  async build(prev) {
    if (!prev?.PW?.cp?.length) throw new Error("no chokepoint list to start from");
    const cps: Cp[] = prev.PW.cp;
    let [first, last] = prev.PW.dates as [string, string];
    const got = await rows(iso(T(last) - 14 * DAY)); // a fortnight back too: PortWatch revises
    if (!got.length) return prev;

    // The newest day can be half-loaded: only days reported for every chokepoint count.
    const perDay = new Map<string, number>();
    for (const r of got) {
      const d = typeof r.date === "number" ? iso(r.date) : String(r.date).slice(0, 10);
      r.date = d;
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    const full = Math.max(...perDay.values());
    const newLast = [...perDay].filter(([, n]) => n === full).map(([d]) => d).sort().pop() ?? last;
    if (newLast > last) {
      const add = Math.round((T(newLast) - T(last)) / DAY);
      for (const cp of cps) for (const k of Object.keys(FIELDS) as Key[]) cp[k].push(...Array(add).fill(null));
      last = newLast;
    }
    const byName = new Map(cps.map((c) => [c.name.toLowerCase(), c]));
    let matched = 0;
    for (const r of got) {
      const d = String(r.date);
      if (d > last) continue;
      const cp = byName.get(String(r.portname).toLowerCase());
      if (!cp) continue;
      const i = Math.round((T(d) - T(first)) / DAY);
      if (i < 0 || i >= cp.t.length) continue;
      matched++;
      for (const k of Object.keys(FIELDS) as Key[]) cp[k][i] = Number(r[FIELDS[k]]);
    }
    if (!matched) throw new Error("PortWatch: no chokepoint names matched the page's");

    const n = cps[0].t.length;
    if (n > KEEP) {
      const drop = n - KEEP;
      for (const cp of cps) for (const k of Object.keys(FIELDS) as Key[]) cp[k] = cp[k].slice(drop);
      first = iso(T(first) + drop * DAY);
    }
    return { ...prev, PW: { ...prev.PW, dates: [first, last], n: cps[0].t.length, cp: cps } };
  },
};
