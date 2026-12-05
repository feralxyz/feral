// Speculators' positioning in the main commodity futures, from the CFTC Commitments of Traders
// (Disaggregated, futures only). "Speculators" = managed money.
// The tile shows the market whose current net position is most extreme against its own
// last three years, as a percentile, with its last 52 weeks drawn as a line.

import { getJson, ordinal, percentileRank, round, type Source } from "../lib";

const DATASET = "https://publicreporting.cftc.gov/resource/72hh-3qpy.json";

const MARKETS: { code: string; name: string }[] = [
  { code: "067651", name: "WTI crude oil" },
  { code: "023651", name: "natural gas" },
  { code: "088691", name: "gold" },
  { code: "084691", name: "silver" },
  { code: "085692", name: "copper" },
  { code: "002602", name: "corn" },
  { code: "005602", name: "soybeans" },
  { code: "001602", name: "wheat" },
  { code: "083731", name: "coffee" },
  { code: "080732", name: "sugar" },
];

interface Row {
  report_date_as_yyyy_mm_dd: string;
  open_interest_all: string;
  m_money_positions_long_all: string;
  m_money_positions_short_all: string;
}

interface Series {
  code: string;
  name: string;
  dates: string[];
  /** Managed money net long as % of open interest, oldest first. */
  netPct: number[];
  percentile: number;
}

async function series(code: string, name: string, since: string): Promise<Series> {
  const q = new URLSearchParams({
    cftc_contract_market_code: code,
    $where: `report_date_as_yyyy_mm_dd >= '${since}'`,
    $order: "report_date_as_yyyy_mm_dd ASC",
    $limit: "500",
    $select: "report_date_as_yyyy_mm_dd,open_interest_all,m_money_positions_long_all,m_money_positions_short_all",
  });
  const rows = await getJson<Row[]>(`${DATASET}?${q}`);
  const dates: string[] = [];
  const netPct: number[] = [];
  for (const r of rows) {
    const oi = Number(r.open_interest_all);
    if (!oi) continue;
    dates.push(r.report_date_as_yyyy_mm_dd.slice(0, 10));
    netPct.push(round(((Number(r.m_money_positions_long_all) - Number(r.m_money_positions_short_all)) / oi) * 100));
  }
  if (netPct.length < 52) throw new Error(`CFTC: only ${netPct.length} weeks for ${name}`);
  const latest = netPct[netPct.length - 1];
  return { code, name, dates, netPct, percentile: percentileRank(netPct, latest) };
}

export const positioning: Source = {
  name: "positioning",
  async collect() {
    const since = new Date(Date.now() - 3 * 365.25 * 864e5).toISOString().slice(0, 10);
    const all: Series[] = [];
    for (const m of MARKETS) {
      try {
        all.push(await series(m.code, m.name, since));
      } catch (err) {
        console.warn(`  positioning: skipped ${m.name}: ${(err as Error).message}`);
      }
    }
    if (!all.length) throw new Error("CFTC: no market could be read");

    // most extreme = furthest from the middle of its own range
    const pick = all.reduce((a, b) => (Math.abs(b.percentile - 50) > Math.abs(a.percentile - 50) ? b : a));
    const last52 = pick.netPct.slice(-52);
    const asof = pick.dates[pick.dates.length - 1];
    const pct = Math.min(99, Math.max(1, Math.round(pick.percentile)));

    return {
      asof,
      tile: {
        value: ordinal(pct),
        caption: `percentile, ${pick.name}`,
        title: `${pick.name[0].toUpperCase()}${pick.name.slice(1)}: speculators' net position, 52 weeks`,
        chart: ["line", last52],
      },
      detail: {
        note: "Managed money net long as % of open interest; percentile against the last 3 years of weekly reports",
        markets: all.map((s) => ({
          code: s.code,
          name: s.name,
          asof: s.dates[s.dates.length - 1],
          netPct: s.netPct[s.netPct.length - 1],
          percentile: round(s.percentile, 1),
          history: s.dates.map((d, i) => [d, s.netPct[i]]),
        })),
      },
    };
  },
};
