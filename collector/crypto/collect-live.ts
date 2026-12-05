// The coin pages' live figures, fetched every collector run (2 CoinGecko calls) and stored in KV
// as "crypto:live" for functions/crypto/_middleware.ts. Also saved to collector/data/crypto-live.json
// so the local dev server shows them.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR } from "../lib";
import { liveCoin, type Live } from "./live";
import { markets } from "./sources";

export const CRYPTO_LIVE_FILE = join(DATA_DIR, "crypto-live.json");

export async function collectCryptoLive(): Promise<string> {
  const coins = JSON.parse(readFileSync(join(import.meta.dir, "coins.json"), "utf8"));
  const t = Date.now();
  const { byId, total } = await markets(Object.keys(coins), true);
  const btc = byId.get("bitcoin");
  if (!btc) throw new Error("no Bitcoin in the market data");
  const m: Live["m"] = {};
  for (const id of Object.keys(coins)) {
    const x = byId.get(id);
    if (x) m[id] = liveCoin(x);
  }
  const live: Live = { t, total, btcIssued: (btc.circulating_supply / 21e6) * 100, m };
  const json = JSON.stringify(live);
  writeFileSync(CRYPTO_LIVE_FILE, json);
  return json;
}
