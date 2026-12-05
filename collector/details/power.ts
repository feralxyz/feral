// Power and passengers page.
//   grids:   daily demand (MWh) of 10 US grids, EIA daily region data, Eastern-time days
//   hourly:  lower 48 demand, last 14 days by UTC hour, EIA hourly region data
//   pax:     people screened at US airports a day, TSA's passenger-volumes page
// Re-reads the last 45 days each time (EIA revises recent days) and keeps older history.

import type { Detail } from "../detail";
import { getJson, key } from "../lib";

const GRIDS = ["US48", "PJM", "ERCO", "MISO", "CISO", "SWPP", "NYIS", "ISNE", "SOCO", "TVA"];
const DAY = 864e5;
const T = (s: string) => Date.parse(`${s}T00:00:00Z`);

interface Grid {
  code: string;
  name: string;
  first: string;
  mwh: (number | null)[];
}

async function eia(path: string, params: Record<string, string>, facets: Record<string, string[]>) {
  const q = new URLSearchParams({ api_key: key("EIA_API_KEY"), "data[0]": "value", "sort[0][column]": "period", "sort[0][direction]": "desc", ...params });
  for (const [f, vals] of Object.entries(facets)) for (const v of vals) q.append(`facets[${f}][]`, v);
  const r = await getJson<{ response?: { data?: { period: string; respondent: string; value: string | number | null }[] }; error?: string }>(
    `https://api.eia.gov/v2/electricity/rto/${path}/data/?${q}`,
  );
  if (r.error) throw new Error(`EIA: ${r.error}`);
  return r.response?.data ?? [];
}

async function tsa(): Promise<Record<string, number>> {
  const res = await fetch("https://www.tsa.gov/travel/passenger-volumes", {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; feral-collector)" },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`TSA ${res.status}`);
  const html = await res.text();
  const out: Record<string, number> = {};
  for (const m of html.matchAll(/<td[^>]*>\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*<\/td>\s*<td[^>]*>\s*([\d,]+)\s*<\/td>/g)) {
    out[`${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`] = Number(m[4].replaceAll(",", ""));
  }
  if (Object.keys(out).length < 20) throw new Error("TSA: table not found");
  return out;
}

export const powerDetail: Detail = {
  name: "power",
  everyMs: 55 * 60_000,
  async build(prev) {
    const grids: Grid[] = prev?.grids ?? [];

    // Daily demand: 45 days x 10 grids.
    const daily = await eia("daily-region-data", { frequency: "daily", length: String(45 * GRIDS.length) }, {
      respondent: GRIDS,
      type: ["D"],
      timezone: ["Eastern"],
    });
    if (daily.length < 20 * GRIDS.length) throw new Error(`EIA daily: only ${daily.length} rows`);
    for (const row of daily) {
      const v = Number(row.value);
      if (!Number.isFinite(v) || v <= 0) continue;
      let g = grids.find((x) => x.code === row.respondent);
      if (!g) grids.push((g = { code: row.respondent, name: row.respondent, first: row.period, mwh: [] }));
      let i = Math.round((T(row.period) - T(g.first)) / DAY);
      if (i < 0) {
        g.mwh = [...Array(-i).fill(null), ...g.mwh];
        g.first = row.period;
        i = 0;
      }
      while (g.mwh.length <= i) g.mwh.push(null);
      g.mwh[i] = v;
    }

    // Hourly lower 48 demand, 14 days.
    const hourly = (await eia("region-data", { frequency: "hourly", length: String(14 * 24 + 6) }, { respondent: ["US48"], type: ["D"] }))
      .map((r) => [r.period, Number(r.value)] as [string, number])
      .filter(([, v]) => Number.isFinite(v) && v > 0)
      .reverse()
      .slice(-14 * 24);
    if (hourly.length < 24 * 10) throw new Error(`EIA hourly: only ${hourly.length} hours`);

    // TSA; a failure keeps the old counts.
    let pax: Record<string, number> = prev?.pax ?? {};
    let pfetched: string = prev?.pfetched ?? "";
    try {
      pax = { ...pax, ...(await tsa()) };
      pfetched = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    } catch (err) {
      console.warn(`  power: ${(err as Error).message}, keeping passenger counts`);
    }
    pax = Object.fromEntries(Object.entries(pax).sort(([a], [b]) => a.localeCompare(b)));

    return { grids, hourly, pfetched, pax };
  },
};
