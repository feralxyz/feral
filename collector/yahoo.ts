// Yahoo Finance daily closes from its free chart API (no key). Dates are the market's own
// (Yahoo stamps FX bars at midnight London, so the exchange's offset is added first).

import { getJson } from "./lib";
import { iso } from "./crypto/format";

let next = 0;

export interface YahooMeta {
  gmtoffset?: number;
  currency?: string;
  fiftyTwoWeekHigh?: number;
  fiftyTwoWeekLow?: number;
}

/** Daily closes { "2026-12-04": close } from `from` (unix seconds) and the chart's meta; `adj` for the close with dividends put back. */
export async function yahooChart(sym: string, from: number, adj = false): Promise<{ closes: Map<string, number>; meta: YahooMeta }> {
  const wait = Math.max(0, next - Date.now());
  next = Math.max(next, Date.now()) + 400;
  if (wait) await Bun.sleep(wait);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${from}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit`;
  const r = await getJson<{
    chart: { result: { meta: YahooMeta; timestamp?: number[]; indicators: { quote: { close: (number | null)[] }[]; adjclose?: { adjclose: (number | null)[] }[] } }[] | null; error?: { description: string } | null };
  }>(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  const res = r.chart.result?.[0];
  if (!res?.timestamp) throw new Error(`Yahoo ${sym}: ${r.chart.error?.description ?? "no data"}`);
  const off = res.meta.gmtoffset ?? 0;
  const v = adj ? res.indicators.adjclose![0].adjclose : res.indicators.quote[0].close;
  const closes = new Map<string, number>();
  res.timestamp.forEach((ts, i) => {
    if (v[i] != null) closes.set(iso((ts + off) * 1000), v[i]!);
  });
  return { closes, meta: res.meta };
}

/** { "2026-12-04": close } from `from` (unix seconds); `adj` for the close with dividends put back. */
export const yahooDaily = async (sym: string, from: number, adj = false) => (await yahooChart(sym, from, adj)).closes;
