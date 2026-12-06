// The Connections panel's "the close" box (mk) and the latest close notes quoted for a subject (res.notes),
// taken from the daily close notes (collector/reports/build.ts saves a summary of each in collector/reports/notes/).
// Until a report exists the panel keeps what it had.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(import.meta.dir, "..", "reports", "notes"); // committed by .github/workflows/reports.yml

/** Words that mark a sentence as about the subject (for the quoted notes). */
const TOPIC: Record<string, RegExp> = {
  commodities: /\b(WTI|Brent|crude|oil|natural gas|gold|silver|copper)\b/i,
  equities: /\b(S&P 500|Nasdaq|Dow|Russell|equit|stocks?)\b/i,
  rates: /\b(Treasur|yield|2s10s|curve|breakeven)\b/i,
  fx: /\b(dollar|euro|EUR\/USD|yen|sterling|DXY)\b/i,
  digital: /\b(bitcoin|ether|crypto)\b/i,
};

export function closeExtras() {
  if (!existsSync(DIR)) return {};
  const files = readdirSync(DIR).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(-3).reverse();
  if (!files.length) return {};
  const reps = files.map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")));
  const latest = reps[0];
  return {
    mk: (sub: any) => {
      const sec = sub.mk?.sec;
      const m = sec && latest.mk?.[sec];
      return m ? { d: latest.date, sec, rows: m.rows, said: m.said } : null;
    },
    notes: (sub: any) => {
      const re = TOPIC[sub.mk?.sec] ?? TOPIC.equities;
      const out = reps
        .map((r) => {
          const all = (r.sentences ?? []) as string[];
          const hit = all.filter((s) => re.test(s));
          return hit.length ? { d: r.date, t: r.title, q: hit[0], c: hit.length } : null;
        })
        .filter(Boolean);
      return out.length ? out : null;
    },
  };
}
