// Every page builder (see collector/pages.ts). Add a page here and its key to collector/page-keys.ts.
import { calendarIndex } from "./calendar/calendar-index";
import { bitcoinPage } from "./crypto/bitcoin";
import { derivativesPage } from "./crypto/derivatives";
import { exchangesPage } from "./crypto/exchanges";
import { networkPage } from "./crypto/network";
import { pricesPage } from "./crypto/prices";
import { stablecoinsPage } from "./crypto/stablecoins";
import { DASHBOARDS } from "./dash/dashboards";
import { dashboardsIndex } from "./dash/index-tiles";
import { centralBanksPage } from "./fed/central-banks";
import { fedRatesPage } from "./fed/fed-rates";
import { recessionPage } from "./fed/recession-watch";
import { fxPage } from "./fx/fx";
import { episodePage, historyIndex } from "./history/market-history";
import type { PageBuilder } from "./pages";
import { worldPage } from "./world/world";

export const PAGE_BUILDERS: PageBuilder[] = [pricesPage, exchangesPage, derivativesPage, networkPage, stablecoinsPage, bitcoinPage, fxPage, fedRatesPage, recessionPage, centralBanksPage, ...DASHBOARDS, dashboardsIndex, historyIndex, episodePage, worldPage, calendarIndex];
