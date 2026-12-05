# Feral (formerly a copy of Andra Markets)

## Rebrand to Feral (2026-12-05)

- "Andra Markets" -> "Feral" in all pages, JS, collector (441 replacements); identifiers too: `window.FERAL_*`, `FeralConsent`, `feral-*` classes and storage keys
- Logo files renamed `feral-mark-dark.png`, `feral-mark-light.png`, `feral-horse.png`; share image `og-image.png` redrawn with "Feral" (original kept nowhere in the project)
- LinkedIn / TikTok links removed (old accounts)
- PLACEHOLDERS to change once real: site address `https://feral.markets` (canonical + og URLs; domain had no DNS on 2026-12-05, not registered by us) and email `hello@feral.markets` (does not receive mail yet)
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
- Still from the live site: hedge-fund-data/<x>/data.js detail snapshots (dated 2026-12-05), company/profile data via the live workers.dev API, leagues sign-in (Supabase): Phase 5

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
| Jets | OpenSky Network | no (account raises limits) | [x] airborne business jets by region; icao24 list from aircraftDatabase.csv, refreshed every 30 days (`collector/data/bizjets.json`) |
| Ships | IMF PortWatch Daily_Ports_Data + Daily_Chokepoints_Data | no | [x] cargo unloaded a day, 2,071 ports (Mt), 60 days; detail has loaded, port calls, tanker/container/dry bulk, chokepoint transits. ~1 week lag. (aisstream.io dropped 2026-12-05: sign-ups closed) |
| Insiders | SEC EDGAR Form 4 + USAspending | no, but SEC wants a contact in the User-Agent | [ ] |
| Orbit | NASA FIRMS | free MAP_KEY (FIRMS_MAP_KEY) | [x] VIIRS NOAA-20 world, 24 h, bars by 13 regions (live site shows more detections: probably several sensors) |
| Power | EIA Hourly Electric Grid Monitor + TSA checkpoint counts | EIA: free key (EIA_API_KEY) | [x] US48 demand latest hour in GW, daily totals 60 days. TSA passengers not yet |

Automatic refresh (2026-12-05): Windows scheduled task "Feral collector" runs `scripts/run-collector.ps1` every 30 min while signed in (hidden window via conhost --headless; skips a run if the last is still going; 25 min limit). Log: `collector/data/collect.log` (last 3,000 lines). A full run takes ~30 s; Insiders re-reads the newest (still filling) SEC day at most every 6 h.
Turn off: `Disable-ScheduledTask -TaskName "Feral collector"`; remove: `Unregister-ScheduledTask -TaskName "Feral collector" -Confirm:$false`

Keys live in `.env` (copied from `.env.example`, git-ignored). Bun loads it automatically.

Later: the sub-pages (ships/, jets/, ...) and live-markets `cx.js` built from the same data.

### Phase 5: decide later
- account/ (sign in) and anything that needs a server or logins: not cloned so far
- Pages that pull live data from the live site's own servers need checking one by one
- Home page links point to the new local pages once they exist

## Notes

- crypto-globe.js loads `/assets/crypto/earth-{day,night,clouds}.jpg` at runtime (downloaded by hand)
- connections.js (live-markets) loads `/hedge-fund-data/cx.js` at runtime: a DAILY data snapshot, saved in public/hedge-fund-data/cx.js as of 2026-12-05. It goes stale; it also points news lookups at the live site's API (andra-profile-api ... workers.dev)
- hedge-fund-data/ headline numbers are baked into the HTML on the day it was imported
- companies/go/ forwards to companies/ (Phase 4)
- site.js patched: search index path `assets/search-index.js` -> `assets/js/search-index.js`; search-index.js in public/assets/js
- Imported pages also lose the live Content-Security-Policy meta (it only allows andramarkets.com)

- consent.js differs from live only by the `||!0` that stops gtag loading
- space.js, markets.js, markets-config.js identical to live
