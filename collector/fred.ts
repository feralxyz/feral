// FRED (St. Louis Fed) series, with the free key in FRED_API_KEY.

import { getJson } from "./lib";

let next = 0;

export interface FredOpts {
  start?: string; // "1976-01-01"
  frequency?: "d" | "w" | "wef" | "m" | "q" | "a";
  aggregation?: "avg" | "eop" | "sum";
  units?: "lin" | "chg" | "ch1" | "pch" | "pc1" | "pca";
}

/** [date, value] pairs, missing values ("." in FRED) left out. */
export async function fred(id: string, o: FredOpts = {}): Promise<[string, number][]> {
  const key = process.env.FRED_API_KEY?.trim();
  if (!key) throw new Error("FRED_API_KEY is not set");
  const wait = Math.max(0, next - Date.now());
  next = Math.max(next, Date.now()) + 600; // FRED allows 120 calls a minute
  if (wait) await Bun.sleep(wait);
  const q = new URLSearchParams({ series_id: id, api_key: key, file_type: "json" });
  if (o.start) q.set("observation_start", o.start);
  if (o.frequency) q.set("frequency", o.frequency);
  if (o.aggregation) q.set("aggregation_method", o.aggregation);
  if (o.units) q.set("units", o.units);
  const r = await getJson<{ observations: { date: string; value: string }[] }>(`https://api.stlouisfed.org/fred/series/observations?${q}`);
  return r.observations.filter((x) => x.value !== "." && x.value !== "").map((x) => [x.date, Number(x.value)]);
}

/** Like fred(), as a map of date to value. */
export const fredMap = async (id: string, o: FredOpts = {}) => new Map(await fred(id, o));
