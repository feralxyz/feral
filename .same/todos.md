# Feral (formerly a copy of Andra Markets)

## Rebrand to Feral (2026-12-05)

- "Andra Markets" -> "Feral" in all pages, JS, collector (441 replacements); identifiers too: `window.FERAL_*`, `FeralConsent`, `feral-*` classes and storage keys
- Logo files renamed `feral-mark-dark.png`, `feral-mark-light.png`, `feral-horse.png`; share image `og-image.png` redrawn with "Feral" (original kept nowhere in the project)
- LinkedIn / TikTok links removed (old accounts)
- PLACEHOLDERS to change once real: site address `https://feralmarkets.com` (canonical + og URLs; chosen 2026-12-06 over feral.markets, not bought yet) and email `hello@feralmarkets.com` (does not receive mail yet)
- Project folder renamed `andra-markets-clone` -> `feral` (2026-12-05); `.claude/launch.json` in the parent folder points at it
- Not renamed on purpose: `scripts/import-page.ps1` (still downloads from andramarkets.com), `cx.js` news API on the live site's workers.dev
- Lines below that mention Andra / andramarkets.com describe where pages were copied from

## Done

- Scrape andramarkets.com (HTML, CSS, JS, assets)
- Vite vanilla project; original markup in `index.html`
- Styles in `src/styles/home.css` + `src/styles/markets.css` (asset URLs -> `/assets/...`)
- Engine scripts in `public/assets/js/` (space, home WebGL, consent, markets/TradingView tape)
- All images/fonts local in `public/assets/` (horse must be same-origin for getImageData)
- Removed original GA / Cloudflare beacon / CSP; consent.js never injects gtag
- `home.js`: lighter particle budget when `navigator.webdriver` (preview screenshots)
- Home page rebuilt locally and running with Bun + Vite (2026-12-05)

## How sub-pages are brought in

- `scripts/import-page.ps1 <path>` downloads one live page to `<path>/index.html`
- Rewrites `../assets/x.css?v=…` -> `/assets/css/x.css`, `x.js` -> `/assets/js/x.js`, images -> `/assets/...`
- Strips the Cloudflare beacon; downloads any CSS/JS/image the page needs that is missing
- CSS `url(...)` inside downloaded stylesheets rewritten to `/assets/...`
- `vite.config.js` picks up every `*/index.html` for the build

## Plan

### Phase 1: shared layer (needed by every sub-page)
- [x] `theme.css`, `site.css`, `site.js` into `public/assets/{css,js}`
- [x] Fonts: `schibsted-grotesk-latin.woff2`; image `andra-mark-light.png`
- [x] `vite.config.js` multi-page input

### Phase 2: simple text pages
- [x] contact/
- [x] legal/
- [x] privacy/

### Phase 3: section map pages (links from the home page)
- [x] markets/ (tools-map.js)
- [x] research-map/ (tools-map.js)
- [x] careers/ (tools-map.js)
- [x] tools-map/ (tools-atoms.js)
- [x] hedge-fund-data/ (hf/landing.css, hf/landing.js, hf/landing-world.js)
- [x] crypto/ (crypto-globe.js)
- [x] live-markets/ (connections.css/js + existing markets.js)
- [x] companies/go/ (company-go.js, search-index.js)

### Phase 4: every page in the live sitemap (2,491 pages) — imported 2026-12-05
- [x] 395 section pages (markets, research, reports, chart of the day, market history, fx, crypto coins, lab, simulators, careers, hedge-fund-data detail pages, ...)
- [x] 2,095 company pages (companies/<ticker>/), each with its logo (2,164 page-folder files in public/)
- [x] Own company data API (2026-12-05), replacing the live andra-profile-api (Finnhub + FMP, which refuses other sites):
  - `api/handler.ts` (routes /quote /news /analysts /fundamentals /peers /search, same JSON shapes) + `api/yahoo.ts` (Yahoo Finance public endpoints, no key; quoteSummary uses a cookie + crumb)
  - served at `/api` by the Vite dev/preview server (plugin in vite.config.js); in-memory cache (price 60 s, news 15 min, figures 24 h), stale copy if Yahoo fails
  - `scripts/use-own-api.ps1` points pages at /api and names Yahoo Finance as the source (run after imports); sources/ and privacy/ updated
  - companies/live/ imported (opens any ticker); tested: company page, live view (all 9 sections), search, Connections news
  - Yahoo's endpoints are unofficial: may change or rate-limit. Fallback if needed: Finnhub free key
  - For hosting: /api must run as a serverless function (Cloudflare Worker / Netlify function wrapping handle())
  - Non-US company pages (e.g. rwe-de) never called the API: their figures are static in the page
- [x] account/ (Sign in): page only; signing in needs the live site's server (Phase 5)
- Not copied: simulators/portfolio-builder/ (live site shows Guess the Fed there, tool not built yet)
- All 2,493 pages checked: complete (end in </html>), no "Andra Markets" left
- rebrand.ps1 renames capital ANDRA only in code names (ANDRA_...), so ship/company names stay (ships data has "CHRIS ANDRA")
- How: `scripts/import-many.ps1 <list> -Skip` (loops import-page.ps1), then `scripts/rebrand.ps1 -Apply`, then `scripts/fetch-page-files.ps1`
- Runtime files fetched by hand: assets/earth-night.jpg, earth-relief.jpg (fx/, world/ globes), assets/lab-risk-{us,europe,asia,fx}.js (lab portfolio + risk tools)
- Page-folder files (logo.png per company/coin, data.js per hedge-fund-data detail page) live in public/<page>/
- Tested in the browser: one page of every template, no failed loads or script errors
- Build: `vite build` handles all pages (~12 s for 1,300)
- Still from the live site until the new Supabase project exists: sign-in and leagues (backend ready in `supabase/`). (hedge-fund-data detail pages and company data now come from our own collectors and /api.)

### Own data pipeline (Option C, chosen 2026-12-05)

Goal: our own collectors replace the live site's daily snapshots, so nothing depends on andramarkets.com.

- `collector/` (Bun + TypeScript): one file per source in `collector/sources/`, run by `bun run collect`
- Each source returns its Hedge Fund Data tile (big number, caption, tooltip, sparkline) and saves `collector/data/<name>.json`
- A failed source keeps its last good figures (same rule as the live site)
- `collector/render-hf.ts` writes the tiles and sparklines into `hedge-fund-data/index.html`
- Schedule: Windows Task Scheduler every 30 min while developing; move to a hosted cron (GitHub Actions / Netlify) before going public

| Tile | Source | Key needed | Status |
|---|---|---|---|
| Positioning | CFTC Commitments of Traders (publicreporting.cftc.gov) | no | [x] managed money net % of OI, 10 commodities, percentile vs 3 years |
| Attention | Wikimedia pageviews | no | [x] 52 articles, latest day ÷ median of prior 60 days (normal ≥ 300/day); 400 ms pacing + one retry on 429 |
| Predictions | Polymarket gamma API + Kalshi | no | [x] top economy event by 24h volume; Kalshi Economics/Financials fallback |
| Jets | OpenSky Network | no (account raises limits) | [x] airborne business jets by region; icao24 to type list from the OpenSky and ADS-B Exchange aircraft databases, refreshed every 30 days (`collector/data/bizjet-types.json`) |
| Ships | IMF PortWatch Daily_Ports_Data + Daily_Chokepoints_Data | no | [x] cargo unloaded a day, 2,071 ports (Mt), 60 days; detail has loaded, port calls, tanker/container/dry bulk, chokepoint transits. ~1 week lag. (aisstream.io dropped 2026-12-05: sign-ups closed) |
| Insiders | SEC EDGAR Form 4 + USAspending | no, but SEC wants a contact in the User-Agent | [x] net open-market P/S over 45 days; day files in `collector/data/insiders-days/` |
| Orbit | NASA FIRMS | free MAP_KEY (FIRMS_MAP_KEY) | [x] VIIRS NOAA-20 world, 24 h, bars by 13 regions (live site shows more detections: probably several sensors) |
| Power | EIA Hourly Electric Grid Monitor + TSA checkpoint counts | EIA: free key (EIA_API_KEY) | [x] US48 demand latest hour in GW, daily totals 60 days (TSA passengers on the Power page) |

Automatic refresh, online (2026-12-05): GitHub Actions `.github/workflows/collect.yml` every 30 min (repo feralxyz/feral, private) → Cloudflare KV store TILES → served by `functions/hedge-fund-data/_middleware.ts`. Site: Cloudflare Pages project "feral" (https://feral-bjk.pages.dev), deployed by `.github/workflows/deploy.yml` on every push to main. Secrets in GitHub: CLOUDFLARE_API_TOKEN (expires 2027-12-05: make a new one then), CLOUDFLARE_ACCOUNT_ID, FIRMS_MAP_KEY, EIA_API_KEY, COLLECTOR_CONTACT.

The old Windows scheduled task "Feral collector" (`scripts/run-collector.ps1`) is disabled since the cloud took over. Back on: `Enable-ScheduledTask -TaskName "Feral collector"`; remove: `Unregister-ScheduledTask -TaskName "Feral collector" -Confirm:$false`

Keys live in `.env` (copied from `.env.example`, git-ignored). Bun loads it automatically.

### Detail pages (2026-12-05)

Each hedge-fund-data/<x>/ page's data.js (window.HFDATA) is rebuilt by `collector/details/<x>.ts`, starting from its last data (first: the copied snapshot in public/), so history carries forward. Run with the tiles; `bun collector/run.ts detail:power` rebuilds one now. Results: `collector/data/details/<x>.json`; online as KV key `detail:<x>` (only changed ones uploaded, list in `collector/data/kv-bulk.json`); locally served by the dev server.

| Page | Refreshed from | Every | Not refreshed |
|---|---|---|---|
| Power | EIA daily (Eastern days) + hourly, TSA passenger page | 1 h | |
| Attention | Wikimedia, 287 subjects, new days appended | 3 h | |
| Positioning | CFTC legacy COT (non-commercial), FINRA daily short volume | 3 h | |
| Predictions | Polymarket (11 tags), Kalshi (followed series + first 15 pages) | 25 min | |
| Orbit | FIRMS VIIRS NOAA-20 + NOAA-21 (SNPP sends nothing now) | 1 h | night lights (monthly), kept |
| Jets | the Jets tile's OpenSky feed; types from OpenSky + ADS-B Exchange databases | every run | |
| Insiders | the Insiders tile's SEC day files (full trade lists, day files v2) + USAspending contracts ≥ $10m | every run | |
| Ships | PortWatch chokepoints | 6 h | live AIS ship positions (no free feed), kept |

Live-markets `cx.js` is built from the same data every 3 hours (`collector/cx/`), served from KV `cx` by `functions/hedge-fund-data/_middleware.ts`.

### Crypto coin pages (2026-12-05)

The 99 `crypto/<slug>/` coin pages (list and per-coin settings: `collector/crypto/coins.json`) are kept current in two layers:

- **Daily** (`bun collector/crypto/build.ts [slug ...]`, run by deploy.yml at 05:15 UTC and on every deploy): rewrites each page's history sections and chart data in place. 75 coins from Coin Metrics Community daily closes (PriceUSD, from the page's own start; network charts AdrActCnt/TxCnt/SplyCur for 26), 24 from a CoinGecko year; Bitcoin from Coin Metrics since 2010. Exchanges (24 pages) and the comparison with the hundred largest from CoinGecko. Closes kept to 5 significant figures, as the old pages did. Rules matched to the old pages: see comments in `collector/crypto/history.ts`.
- **Every 30 minutes** (collector run, 2 CoinGecko calls): quote, opening line, key figures, supply and today's chart point. Stored as KV `crypto:live`, applied by `functions/crypto/_middleware.ts` as pages are served (`collector/crypto/live.ts`); locally by the dev server from `collector/data/crypto-live.json`.

The monthly-buying figures in "If you had put in $1,000" are approximate (evenly spaced buys).

### Page parts (overnight 2026-12-05, branch `overnight`)

Each builder returns the changing parts of one page (`collector/page-builders.ts`, keys in `collector/page-keys.ts`); stored as KV `page:<key>` and written into the files at deploy. Test one: `bun collector/test-page.ts <key> [--write]` (then `git checkout -- <dir>`). Each was checked against the page as copied: figures identical unless noted.

| Page | Sources | Every | Notes |
|---|---|---|---|
| crypto/prices, exchanges, derivatives, network | CoinGecko (free), others | 25 min–3 h | |
| crypto/stablecoins | DefiLlama | 3 h | dollar coins only |
| crypto/bitcoin | Coin Metrics, mempool.space, Yahoo | 25 min | portfolio within $1 of the old page |
| fx | Yahoo (40 pairs), OECD 3-month rates | 2 h | a dated daily analysis is written after each session (`collector/reports/fx-note.ts`) |
| fed-rates | FRED, Fed FOMC calendar, CME fed funds futures (Yahoo ZQ) | 25 min | |
| recession-watch | FRED | 6 h | |
| central-banks | BIS, FRED, ECB, Bank of England, Fed | 6 h | ECB/BoE/BoJ/Fed meeting dates in `collector/fed/cb-meta.json`, read daily from the banks' own calendars by `collector/fed/cb-dates.ts` (calendar.yml) |
| dashboards (8 of 9) | Yahoo, FRED | 2–12 h | watchlist-breadth gets a new session from each close note (`collector/reports/breadth.ts`); the index tiles are drawn from the other eight's saved data (`collector/dash/index-tiles.ts`) |
| market-history (index + since-2024 episode) | Yahoo ^GSPC | 6 h | the 35 past episodes are fixed |
| world | Yahoo (50 indices + currencies) | 2 h | bond yields, GDP, inflation, unemployment in `collector/world/meta.json`, refreshed at each deploy from the OECD and World Bank by `collector/world/slow.ts` (the IMF API refuses automated requests: Taiwan keeps its figures); Yahoo stopped updating ^MERV on 16 Oct 2026, so Argentina keeps its last figures |

Company pages (2,094): `bun collector/companies/build.ts [slug ...]`, run by deploy.yml daily, rewrites the price-linked parts in place from Yahoo's chart API (~15 min): quote, market value, P/E, price to book, yield, 52-week range, chart, returns vs sector and benchmark, risk, peers' P/E and yield. Multiples move with the price from `collector/companies/base.json` (the pages as copied, 4 Dec 2026), so they do not drift. Report figures in the pages (years, quarters, "where revenue goes", the valuation base, lede and key figures) are as copied on 4 Dec 2026: they match Yahoo's public fundamentals-timeseries exactly, so a refresher is possible (TODO: rebuild them when Yahoo has a newer fiscal year; many derived texts to match). The ~900 US pages also load fresh fundamentals, analysts and peers from /api: Yahoo refuses quoteSummary to Cloudflare, so `collector/companies/profiles.ts` (deploy.yml) saves them daily as `public/api-cache/<T>.json` and `functions/api/[[path]].ts` answers from those copies. Yahoo has only one CSI 300 point, so the 211 China A-share pages show n/a for their benchmark (as before). JPL.NS has too little history and keeps its page.

Calendar: the index (key `calendar`, hourly, `collector/calendar/calendar-index.ts`) rolls to the five weeks from the current New York week, taking the rows from the week pages (`calendar/week/<monday>/`). The week pages are refreshed daily by `.github/workflows/calendar.yml` (`collector/calendar/build.ts`, sources in `sources.ts`): FRED release dates (BLS, Census, BEA, G.17, DOL, UMich) with previous figures, TreasuryDirect, the Fed calendar and FOMC, ECB/BoE/BoJ (`cb-meta.json`), Eurostat, ONS, market-structure rules, Yahoo earnings for the 2,084 company pages. Also S&P Global PMIs (its release calendar), ISM (first and third business days), China's statistics bureau (its yearly calendar; the next year's appears in late December), ECB Executive Board speeches (its weekly schedule). Kept as they were: one-off events. Actuals: FRED-covered US releases, and earnings (Yahoo's reported EPS and the first session's move against the local index, for the last three weeks).

Close notes and FX analyses: written after every US session by `.github/workflows/reports.yml` (`collector/reports/build.ts`), rule-based (no language model).

Accounts and Leagues: our own Supabase backend in `supabase/` (schema + `league` edge function, see `supabase/README.md`). The pages still point at the old project until the new one is created and `bun collector/supabase-config.ts <url> <publishable key>` is run.

### Phase 5: decide later
- account/ (sign in) and anything that needs a server or logins: not cloned so far
- Pages that pull live data from the live site's own servers need checking one by one
- Home page links point to the new local pages once they exist

## Notes

- crypto-globe.js loads `/assets/crypto/earth-{day,night,clouds}.jpg` at runtime (downloaded by hand)
- connections.js (live-markets) loads `/hedge-fund-data/cx.js` at runtime: rebuilt every 3 hours (see above); it still points news lookups at the live site's API (andra-profile-api ... workers.dev)
- hedge-fund-data/ headline numbers are baked into the HTML on the day it was imported
- companies/go/ forwards to companies/ (Phase 4)
- site.js patched: search index path `assets/search-index.js` -> `assets/js/search-index.js`; search-index.js in public/assets/js
- Imported pages also lose the live Content-Security-Policy meta (it only allows andramarkets.com)

- consent.js differs from live only by the `||!0` that stops gtag loading
- space.js, markets.js, markets-config.js identical to live
