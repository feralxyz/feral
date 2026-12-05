import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dir, "..");
export const DATA_DIR = join(import.meta.dir, "data");

/** One Hedge Fund Data tile on the landing page. */
export interface Tile {
  /** Big figure, already formatted, e.g. "2nd" or "427.6 GW". */
  value: string;
  /** Line under the figure, e.g. "percentile, WTI crude oil". */
  caption: string;
  /** Tooltip describing the sparkline. */
  title: string;
  /** Sparkline drawn by landing.js: "line", "bars" or "pm" (plus/minus bars). */
  chart: ["line" | "bars" | "pm", number[]];
}

export interface SourceResult {
  tile: Tile;
  /** Date the figures describe (ISO), not the date they were read. */
  asof: string;
  /** Anything a detail page will need later. */
  detail?: unknown;
}

export interface Source {
  /** Folder name of the tile's page, e.g. "positioning". */
  name: string;
  collect(): Promise<SourceResult>;
}

/** Saved result: last good figures plus when they were read. */
export interface Saved extends SourceResult {
  readAt: string;
  source: string;
}

const UA = "feral-local-collector/0.1";

export async function getJson<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
      return (await res.json()) as T;
    } catch (err) {
      last = err;
      await Bun.sleep(1500 * (attempt + 1));
    }
  }
  throw last;
}

export function load(name: string): Saved | null {
  const file = join(DATA_DIR, `${name}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Saved) : null;
}

export function save(name: string, data: Saved): void {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(join(DATA_DIR, `${name}.json`), JSON.stringify(data, null, 2));
}

export function ordinal(n: number): string {
  const r = Math.round(n);
  const t = r % 100;
  if (t >= 11 && t <= 13) return `${r}th`;
  return r + (["th", "st", "nd", "rd"][r % 10] ?? "th");
}

/** Share of values strictly below x plus half of ties, 0..100. */
export function percentileRank(values: number[], x: number): number {
  if (!values.length) return 50;
  let below = 0;
  let equal = 0;
  for (const v of values) {
    if (v < x) below++;
    else if (v === x) equal++;
  }
  return ((below + equal / 2) / values.length) * 100;
}

/** Free API keys, read from feral/.env (Bun loads it on its own). */
const KEYS: Record<string, string> = {
  FIRMS_MAP_KEY: "https://firms.modaps.eosdis.nasa.gov/api/map_key/",
  EIA_API_KEY: "https://www.eia.gov/opendata/register.php",
};

export function key(name: keyof typeof KEYS | string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`no ${name} in .env (free key: ${KEYS[name] ?? "see .env.example"})`);
  return v;
}

/**
 * User-Agent with the contact from .env (COLLECTOR_CONTACT), for sources that ask for one
 * (Wikimedia, later SEC EDGAR). Other sources get the plain UA, so the contact goes nowhere else.
 */
export function contactHeaders(): Record<string, string> {
  const c = process.env.COLLECTOR_CONTACT?.trim();
  return c ? { "User-Agent": `${UA} (${c})` } : {};
}

export const hasKey =(name: string) => Boolean(process.env[name]?.trim());

export const round =(n: number, dp = 2) => Math.round(n * 10 ** dp) / 10 ** dp;
