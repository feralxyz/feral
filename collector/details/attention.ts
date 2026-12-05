// Readers' attention page: daily English Wikipedia readers (people only) for the page's
// ~290 subjects, 400 days each, every series ending on the same day (D.last).
// Adds the days since the last build from the Wikimedia pageviews API; Wikimedia publishes
// a day once it's over, so this does real work about once a day.

import type { Detail } from "../detail";
import { contactHeaders, getJson } from "../lib";

const API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user";
const KEEP = 400;
const DAY = 864e5;
const T = (s: string) => Date.parse(`${s}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const ymd = (s: string) => s.replaceAll("-", "");

interface Art {
  k: string;
  n: string;
  a: string;
  g: string;
  f: string;
  v: (number | null)[];
}

export const attentionDetail: Detail = {
  name: "attention",
  everyMs: 3 * 3600_000,
  async build(prev) {
    if (!prev?.arts?.length) throw new Error("no subject list to start from");
    const arts: Art[] = prev.arts;
    const yesterday = iso(Date.now() - DAY);
    if (prev.last >= yesterday) return prev;

    // Re-read 3 days before the last one too (late corrections), up to yesterday.
    const from = iso(T(prev.last) - 3 * DAY);
    const got = new Map<string, Map<string, number>>();
    let newest = prev.last as string;
    let errors = 0;
    for (const art of arts) {
      const url = `${API}/${encodeURIComponent(art.a)}/daily/${ymd(from)}/${ymd(yesterday)}`;
      const init = { headers: contactHeaders() };
      try {
        const r = await getJson<{ items?: { timestamp: string; views: number }[] }>(url, init).catch(async (err) => {
          if (String(err?.message).startsWith("404")) return { items: [] };
          if (!String(err?.message).startsWith("429")) throw err;
          await Bun.sleep(15_000);
          return getJson<{ items?: { timestamp: string; views: number }[] }>(url, init);
        });
        const m = new Map<string, number>();
        for (const it of r.items ?? []) {
          const d = `${it.timestamp.slice(0, 4)}-${it.timestamp.slice(4, 6)}-${it.timestamp.slice(6, 8)}`;
          m.set(d, it.views);
          if (d > newest) newest = d;
        }
        got.set(art.a, m);
      } catch (err) {
        errors++;
        if (errors <= 5) console.warn(`  attention: ${art.n}: ${(err as Error).message}`);
      }
      await Bun.sleep(250);
    }
    if (got.size < arts.length * 0.8) throw new Error(`Wikimedia: only ${got.size} of ${arts.length} subjects read`);
    if (newest <= prev.last) return prev; // nothing new published yet

    for (const art of arts) {
      const last = iso(T(art.f) + (art.v.length - 1) * DAY);
      // Extend to the new last day; days not read stay empty (the page shows them as 0).
      for (let t = T(last) + DAY; t <= T(newest); t += DAY) art.v.push(null);
      const m = got.get(art.a);
      if (m) {
        for (const [d, views] of m) {
          const i = Math.round((T(d) - T(art.f)) / DAY);
          if (i >= 0 && i < art.v.length) art.v[i] = views;
        }
      }
      if (art.v.length > KEEP) {
        const drop = art.v.length - KEEP;
        art.v = art.v.slice(drop);
        art.f = iso(T(art.f) + drop * DAY);
      }
    }
    return { fetched: new Date().toISOString().replace(/\.\d+Z$/, "Z"), last: newest, arts };
  },
};
