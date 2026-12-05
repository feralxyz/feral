// Run after `wrangler kv bulk put collector/data/kv-bulk.json` worked, so unchanged detail
// pages and page parts aren't uploaded again next time (see writeKvBulk in detail.ts, pages.ts).
import { markUploaded } from "./detail";
import { markPagesUploaded } from "./pages";
markUploaded();
markPagesUploaded();