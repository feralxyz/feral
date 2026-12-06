# Making Feral entirely its own

Feral began as a copy of andramarkets.com: its pages, text, scripts, styles and images were downloaded and
renamed. This list is what is still theirs, so it can be replaced with original work. Replace, don't reword:
new text written from scratch, new code, new designs. Facts and figures (prices, rates, filings, dates) are
nobody's; the wording, layout, code and pictures around them are.

Not legal advice. Before a public launch, especially one that earns money, have a lawyer check.

## Step 1: ties to their site (done, 6 Dec 2026)

- Deleted the scripts that downloaded pages and files from andramarkets.com (`import-page`, `import-many`,
  `fetch-page-files`) and the one-off conversion scripts that held their server's address (`rebrand`,
  `use-own-api`).
- Removed the Google Analytics ID `G-WCE2TNGWQR` that came with the copied pages from all 2,495 pages. It
  was not yours. Its loader was already switched off; now the cookie notice no longer offers "Measurement" either.
- Legal and Privacy no longer name the original site's owner as Feral's publisher.
- Checked: no page or script calls their servers. The company data and news lookups use your own `/api`.

## Their brand (done, 6 Dec 2026)

- Their rearing-horse logo is replaced everywhere by Feral's own mark: a hollow candlestick shaped into an F,
  its top bar breaking upward into an arrow (header, footer, home page particles, link-preview image,
  report pages). The tab and phone icons use the same F cut out of a solid tile.
- Their tagline "Markets, on the record." is now "Markets, untamed." (home page, link-preview image and text).
- Done in the writing rewrite: the Leagues divisions, once named after a horse's gaits, are now Pup, Prowler, Hunter,
  Alpha and Feral. "On the record" no longer appears in the page text.

## Their writing: rewrite from scratch

| What | Pages |
| --- | --- |
| ~~Legal notice and Privacy~~ | Done 6 Dec 2026: rewritten from scratch in a US style, with a short EU and UK section, listing only the services the site really uses. To do: publish the licence texts of the open-licence fonts and MapLibre with the site, and make hello@feralmarkets.com receive mail. |
| ~~Break into Wall Street guide~~ | Done 6 Dec 2026: rewritten from scratch as "Getting into finance" (the old name is another company's brand), with its own `guide.css` and `guide.js`. `careers.js` and `wall-street-path.js` deleted. |
| ~~The 9 technicals pages~~ | Done 6 Dec 2026: new ideas, worked examples, questions and answers, built on `tech.css` and `tech.js` (progress saved as feral-tech-<topic>). `technicals.js` deleted. Old progress from the previous script is not carried over. |
| ~~Interview questions and model answers~~ | Done 6 Dec 2026: Interview Prep rebuilt around live weekly prices from /api/quote (which now also returns the week's change) with rule-based prompts, a one-minute answer frame and 36 new questions by desk; the simulator rebuilt (`sim.js`, `ip.css`) on the technicals and Interview Prep questions. `interview-sim.js` and `interview-clock.js` deleted. |
| ~~Firm profiles~~ | Done 6 Dec 2026: rebuilt by `scripts/build-firms.ts` from the Recruiting calendar, with Feral's own one-line profiles (`scripts/firm-profiles.ts`), `firm-list.css` and `firm-list.js`. `firms.js` deleted. The calendar's programme list itself (names, dates, links) came with the copy: re-check it against the firms' sites. |
| ~~Methodology and Data sources~~ | Done 6 Dec 2026: rewritten from scratch to match what the code does now (fixed-rule notes with no review queue, real refresh times from the workflows and the scheduler, every source the collectors call), with `msrc.css`. |
| ~~Market history episodes~~ | Done 6 Dec 2026: every episode story rewritten (36 S&P 500, 8 Euro Stoxx 50, 14 Nikkei 225; the Nasdaq reuses the S&P texts) in `scripts/episodes.ts` and applied by `scripts/apply-episodes.ts` to the 37 pages, both simulators and the search index, with new introductions, "Play it" and "How the figures are measured" text. |
| Page introductions everywhere | Front pages done 6 Dec 2026: the introductions, section text, explanations and search/preview descriptions of the home page and the 25 section front pages, plus the shared text on the calendar week pages and five crypto pages, rewritten in `scripts/intros.ts` and applied by `scripts/apply-intros.ts`. The Leagues divisions are now Pup, Prowler, Hunter, Alpha and Feral. Still to do: the inner pages (the 9 dashboards, 11 Lab tools, 10 simulators, 8 hedge fund data pages, the crypto, FX and company page templates, and the World page's measure definitions). |
| Old reports written by their site | `reports/`, `chart-of-the-day/`, `fx/` dated before your collectors took over (about 170 pages). Delete, or rebuild from your own data. |

## Their code: rewrite with new designs

Stylesheets: `site.css`, `theme.css`, `home.css`, `markets.css`, `account.css`, `connections.css`, `fund.css`,
`leagues.css`, `terminal.css` and the Hedge Fund Data sheets in `css/hf/` (except `rail.css`, `story.css`).
The redesign layer sits on top of these; they still do most of the layout.

Scripts in `public/assets/js/` (about 70, unchanged since copying):

- Section maps: `tools-map.js` (the Research and Careers constellations), `tools-atoms.js` (the Tools
  atoms). These drawings are their design: they need a new idea, not a lookalike.
  The live layer on top (`map-x.js`) is yours.
- Simulators and games: `fed-game.js`, `fed-night.js`, `quiz-game.js`, `session-gen.js`, `portfolio.js`,
  `fund.js`, `terminal.js`, `lab.js`
- Careers: `tracker.js`, `recruiting.js`, `recruiting-ahead.js`
- Pages and charts: `home.js`, `home-live.js`, `markets.js`, `markets-config.js`, `calendar.js`,
  `calendar-next.js`, `centralbanks.js`, `fedrates.js`, `fx.js`, `recession.js`, `recession-seis.js`,
  `market-history.js`, `history-water.js`, `chart-of-the-day.js`, `notes-ribbon.js`, `library-map.js`,
  `dashboard.js`, `dash-wall.js`, `world.js`, `globe.js`, `earth.js`, `earth-geo.js`,
  `banks-map.js`, `horizon.js`, `lens.js`, `tools-figure.js`, `space.js`, `page-tabs.js`
- Companies and crypto: `company.js`, `company-go.js`, `profile.js`, `crypto-*.js` (8 files)
- Site parts: `site.js`, `consent.js`, `account.js`, `connections.js`, `leagues.js`, `league-api.js`
- Hedge Fund Data: `hf/attention.js`, `insiders.js`, `jets.js`, `landing.js`, `landing-world.js`,
  `orbit.js`, `positioning.js`, `power.js`, `predictions.js`, `ships.js`

## Their page templates

Every page's HTML structure came from their site, including the 2,097 company pages and 106 crypto pages.
Your collectors refresh the figures in them, but build new pages by copying the newest existing page, so
the layout stays theirs. Fix: new templates of your own that the collectors build pages from.

## Check where these came from

Images with no record of their source: `earth-day.jpg`, `earth-night.jpg`, `earth-relief.jpg`,
`us-night.jpg`, `crypto/earth-*.jpg` (probably NASA, which is free to use; confirm), `saturn.jpg`,
`saturn-ring.png`, `space*.webp`, `crypto-sign.webp`.

## Already yours or free to use

- Yours: the redesign layer (`redesign.css`, `motion.js`), `hub.js`/`hub.css`, `map-x.js`/`map-x.css`,
  `crypto-x.js`/`crypto-x.css`, `hf/story.js`, `hf/rail.js` and their stylesheets, the data collectors
  (`collector/`), the data API (`api/`), the server functions (`functions/`), the workflows and the data
  they produce.
- Open licence, fine to keep: the MapLibre map library, the Inter and Schibsted Grotesk fonts.
