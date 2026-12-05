// Power: electricity demand in the US lower 48 states, from the EIA Hourly Electric Grid Monitor.
// Needs a free key in .env as EIA_API_KEY. Big figure = latest hour (MWh in an hour = average MW);
// sparkline = total demand per full day (UTC), 60 days.

import { getJson, key, round, type Source } from "../lib";

interface Row {
  period: string; // "2026-12-05T14" (UTC hour)
  value: number | string | null;
}

export const power: Source = {
  name: "power",
  async collect() {
    const q = new URLSearchParams({
      api_key: key("EIA_API_KEY"),
      frequency: "hourly",
      "data[0]": "value",
      "facets[respondent][]": "US48",
      "facets[type][]": "D",
      "sort[0][column]": "period",
      "sort[0][direction]": "desc",
      offset: "0",
      length: String(62 * 24),
    });
    const r = await getJson<{ response?: { data?: Row[] }; error?: string }>(
      `https://api.eia.gov/v2/electricity/rto/region-data/data/?${q}`,
    );
    if (r.error) throw new Error(`EIA: ${r.error}`);
    const rows = (r.response?.data ?? [])
      .map((d) => ({ period: d.period, mw: Number(d.value) }))
      .filter((d) => Number.isFinite(d.mw) && d.mw > 0);
    if (rows.length < 24 * 30) throw new Error(`EIA: only ${rows.length} hours returned`);

    const latest = rows[0]; // sorted newest first
    const byDay = new Map<string, { sum: number; hours: number }>();
    for (const { period, mw } of rows) {
      const day = period.slice(0, 10);
      const d = byDay.get(day) ?? { sum: 0, hours: 0 };
      d.sum += mw;
      d.hours++;
      byDay.set(day, d);
    }
    const days = [...byDay]
      .filter(([, d]) => d.hours === 24)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-60)
      .map(([day, d]) => ({ day, gwh: round(d.sum / 1000, 1) }));

    return {
      asof: `${latest.period}:00Z`,
      tile: {
        value: `${(latest.mw / 1000).toFixed(1)} GW`,
        caption: "lower 48, now",
        title: "Lower 48 demand a day, 60 days",
        chart: ["line", days.map((d) => d.gwh)],
      },
      detail: { latestHourUtc: latest.period, latestMw: latest.mw, days },
    };
  },
};
