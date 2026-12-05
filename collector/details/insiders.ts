// Insiders page.
//   trades: every open-market purchase (P) and sale (S) by company officers, directors and 10%
//           owners in the last 45 days, from the SEC Form 4 filings the Insiders tile reads
//           (collector/data/insiders-days). Newest first.
//   acts:   large US government contracts to listed companies (see details/contracts.ts).

import type { Detail } from "../detail";
import { savedDays } from "../sources/insiders";
import { contracts } from "./contracts";

export const insidersDetail: Detail = {
  name: "insiders",
  everyMs: 0,
  async build(prev) {
    const days = savedDays();
    const trades = days.flatMap((d) => d.trades ?? []);
    if (days.length < 20 || trades.length < 500) throw new Error(`only ${trades.length} trades in ${days.length} days saved so far`);
    trades.sort((a, b) => b.d.localeCompare(a.d) || b.v - a.v);

    let acts = prev?.acts ?? [];
    try {
      acts = await contracts(prev?.acts ?? []);
    } catch (err) {
      console.warn(`  insiders: contracts: ${(err as Error).message}, keeping the last list`);
    }
    return { fetched: new Date().toISOString().replace(/\.\d+Z$/, "Z"), trades, acts };
  },
};
