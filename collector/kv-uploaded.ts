// Run after `wrangler kv bulk put collector/data/kv-bulk.json` worked, so unchanged detail
// pages aren't uploaded again next time (see writeKvBulk in detail.ts).
import { markUploaded } from "./detail";
markUploaded();
