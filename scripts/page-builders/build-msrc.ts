// Writes /methodology/ and /sources/ (main, title, descriptions). Run: bun build-msrc.ts
import { readFileSync, writeFileSync } from "fs";
const SITE = "C:/Users/kaelia/Documents/website/feral/";
function splice(file: string, main: string, title: string, desc: string) {
  const f = SITE + file;
  let h = readFileSync(f, "utf8");
  const a = h.indexOf("<main"), b = h.indexOf("</main>") + 7;
  h = h.slice(0, a) + main + h.slice(b);
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${title}"`)
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${desc}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${desc}"`);
  if (!h.includes("/assets/css/guide.css")) h = h.replace('<link rel="stylesheet" href="/assets/css/redesign.css">', '<link rel="stylesheet" href="/assets/css/redesign.css"><link rel="stylesheet" href="/assets/css/guide.css"><link rel="stylesheet" href="/assets/css/tech.css"><link rel="stylesheet" href="/assets/css/msrc.css">');
  if (!h.includes("msrc.css")) throw new Error("css " + file);
  writeFileSync(f, h);
}
const sec = (n: number, id: string, h: string, body: string) =>
  `<section class="gd-sec" id="${id}" aria-labelledby="${id}-h"><p class="gd-n" aria-hidden="true">${String(n).padStart(2, "0")}</p><h2 id="${id}-h">${h}</h2>${body}</section>`;
const toc = (items: [string, string][]) => `<nav class="gd-toc" aria-label="On this page"><ol>${items.map(([id, t], i) => `<li><a href="#${id}"><b>${String(i + 1).padStart(2, "0")}</b>${t}</a></li>`).join("")}</ol></nav>`;
const head = (kick: string, h1: string, lede: string, meta: string[]) => `<header class="page__head gd-head">
      <p class="gd-kick">${kick}</p>
      <h1 class="page__title">${h1}</h1>
      <p class="lede">${lede}</p>
      <ul class="tc-meta">${meta.map(m => `<li>${m}</li>`).join("")}</ul>
    </header>`;

/* ------------------------------ Methodology ------------------------------ */
const M: [string, string, string][] = [
  ["m-note", "The daily close note", `
    <p class="gd-lede">One note for each US trading day, written on weekdays at 22:30 UTC, after the New York close. It is assembled in two steps, both automatic.</p>
    <ol class="ms-flow">
      <li><b>Collect the facts.</b> The closing level and change of 74 markets, from US and world stock indices, sectors and investment styles to bonds, currencies, commodities, volatility and the largest coins, plus 26 large US companies we track. Prices come from Yahoo Finance; the Treasury yield curve, breakeven inflation and real yields from FRED.</li>
      <li><b>Write by fixed rules.</b> A program turns those facts into sentences. The rules decide which facts to mention and which verbs to use (“slip”, “rally”, “hold flat”); every number in the note is read straight from the facts. No language model writes the notes.</li>
      <li><b>Publish.</b> The note is committed to the site and the site is rebuilt. If the facts are too thin, for example the S&amp;P 500 is missing or fewer than 20 of the 26 companies closed, no note is written that day.</li>
    </ol>
    <div class="ms-two">
      <div><h3>The risk barometer</h3><p>A single number for the day's mood. It takes the day's moves in the S&amp;P 500, Nasdaq 100, Russell 2000, high-yield bonds (HYG) and bitcoin, minus the moves in the VIX, and minus half the moves in gold, long Treasuries (TLT) and the dollar index. Each move is first divided by that market's typical daily move over its last 61 sessions and capped at three. The average reads <b>risk-on</b> at +0.3 or more, <b>defensive</b> at −0.3 or less, and <b>mixed</b> in between.</p></div>
      <div><h3>Breadth and the curve</h3><p>Breadth counts how many of the 26 tracked companies rose and fell; a move smaller than 0.05% counts as unchanged. FRED usually publishes a day's Treasury yields a day later, so until it does, the note uses Yahoo Finance's yield indices for the 3-month, 5-, 10- and 30-year maturities, and says which source it used.</p></div>
    </div>
    <p class="gd-note">Notes up to 4 December 2026 were drafted by a language model from a similar set of facts. Notes from 5 December 2026 are written by the fixed rules above.</p>`],
  ["m-fx", "The FX daily analysis", `
    <p class="gd-lede">Written straight after the close note, the same way: by fixed rules, from closing prices of 40 currency pairs (Yahoo Finance) and three-month interest rates published by the OECD. It appears on the FX page and in its archive.</p>`],
  ["m-pages", "Data pages and dashboards", `
    <p class="gd-lede">The data pages (dashboards, FX, Fed rates, central banks, the world map, market history and crypto) are refreshed every 30 minutes. The company and coin pages' price histories are rebuilt once a day before the US open, at 05:15 UTC. Each page shows the date of its own figures, not the date it was built.</p>
    <ul class="ms-list">
      <li><b>Dashboards.</b> Sectors, global indices, currencies, commodities, volatility and cross-asset correlation from Yahoo Finance closes; credit spreads and inflation and jobs from FRED. Price changes leave out dividends. Futures use the front month, which can jump slightly when it rolls to the next contract.</li>
      <li><b>Rates and central banks.</b> Fed policy, the Treasury curve and recession indicators from FRED and the Federal Reserve; other central banks from their own data portals and the Bank for International Settlements.</li>
      <li><b>World and FX.</b> Index returns, volatility and currencies from Yahoo Finance; bond yields, growth, inflation and unemployment from the IMF, OECD and World Bank, which update monthly or quarterly.</li>
      <li><b>Companies.</b> Price history on the 2,000-plus company pages is rebuilt daily from Yahoo Finance. The live quote at the top of a company page is fetched when you open it and may be up to five minutes old; Yahoo's own quotes are often delayed.</li>
      <li><b>Crypto.</b> Live prices from CoinGecko every 30 minutes; daily history from Coin Metrics; Bitcoin's network from mempool.space; options from Deribit; stablecoins from DefiLlama.</li>
    </ul>`],
  ["m-hf", "Hedge Fund Data screens", `
    <p class="gd-lede">Eight screens of alternative data: signals investors watch that aren't prices. The tiles refresh every 30 minutes; each source updates at its own pace, which the screen states.</p>
    <ul class="ms-list">
      <li><b>Attention:</b> daily readers of English Wikipedia articles, counting people, not bots.</li>
      <li><b>Insiders:</b> share purchases and sales by company officers and directors, from SEC Form 4 filings, and federal contract awards from USAspending.gov.</li>
      <li><b>Business jets:</b> jets in the air from OpenSky Network's live feed, matched to aircraft types using ADS-B Exchange's public aircraft list.</li>
      <li><b>From orbit:</b> fires and gas flares detected by satellite in the last 24 hours, from NASA FIRMS.</li>
      <li><b>Positioning:</b> what speculators hold in commodity futures, from the CFTC's weekly reports, and daily short-sale volume from FINRA.</li>
      <li><b>Power:</b> US electricity demand from the EIA, and airport passenger counts from the TSA.</li>
      <li><b>Prediction markets:</b> the most-traded questions on Polymarket and Kalshi, shown as the probabilities those markets imply.</li>
      <li><b>Ships:</b> traffic through the world's shipping chokepoints, from IMF PortWatch.</li>
    </ul>`],
  ["m-cal", "The calendars", `
    <div class="ms-two">
      <div><h3>Economic calendar</h3><p>Refreshed daily at 10:00 UTC from the release schedules the publishers post themselves: the Bureau of Labor Statistics, the Bureau of Economic Analysis, the Census Bureau, the Federal Reserve and other central banks, the Treasury, and others. Earnings dates come from Yahoo Finance and move when companies confirm them.</p></div>
      <div><h3>Recruiting calendar</h3><p>Firms' internship and graduate programmes, with dates from each firm's careers site or the posting itself. These are entered by hand, not collected automatically, so some go unchecked for a while; the page marks those. Always check a date on the firm's own site.</p></div>
    </div>`],
  ["m-limits", "What this can't tell you", `
    <ul class="ms-list">
      <li>Feral uses free, public sources. They're occasionally late, revised or wrong, and a mistake upstream will show here too.</li>
      <li>When a source fails, the page keeps its last good figures, with their date, rather than showing nothing. Check the date on anything you rely on.</li>
      <li>Economic data is often revised after it's first published. The figures here are what the source showed when it was collected.</li>
      <li>Rule-written notes describe what happened; they don't explain why with any authority. Treat the wording as a summary, not a judgement.</li>
      <li>Nothing here is investment advice. See the <a href="../legal/">Legal notice</a>.</li>
    </ul>`],
  ["m-fix", "Corrections", `
    <p class="gd-lede">If a figure looks wrong, tell us at <a href="mailto:hello@feralmarkets.com">hello@feralmarkets.com</a> with the page and the date. If the source was wrong, we say so on the page once it's corrected there. If our rules or code were wrong, we fix them and rebuild the affected pages.</p>`],
];
const meth = `<main id="main" class="page gd ms">
  <div class="wrap">
    ${head('<a href="../sources/">Data sources</a> · Methodology', "Methodology", "How Feral's notes are written, how often each page refreshes, and what the numbers can and can't tell you.", ["No language model in current notes", "Every page dated", "Reviewed 6 Dec 2026"])}
    ${toc(M.map(([id, t]) => [id, t.replace("Hedge Fund Data screens", "Hedge Fund Data").replace("What this can't tell you", "Limits").replace("Data pages and dashboards", "Data pages")]))}
    <div class="gd-body">
      ${M.map(([id, h, b], i) => sec(i + 1, id, h, b)).join("\n      ")}
    </div>
  </div>
</main>`;
splice("methodology/index.html", meth, "Methodology: Feral", "How Feral's daily notes are written by fixed rules, how often each data page refreshes, and the limits of the figures.");

/* ------------------------------ Data sources ------------------------------ */
type S = [string, string, string, string, string, [string, string][]]; // name, url, what, how often, access, used in
const G: [string, string, S[]][] = [
  ["s-markets", "Market prices", [
    ["Yahoo Finance", "https://finance.yahoo.com/", "Daily closes and recent prices for indices, stocks, ETFs, currencies, futures, volatility indices and coins; earnings dates.", "Daily, and when a page asks for a live quote", "Public web data, no key", [["Close notes", "../reports/"], ["Dashboards", "../dashboards/"], ["Companies", "../companies/"], ["World", "../world/"], ["FX", "../fx/"]]],
  ]],
  ["s-econ", "Economic data", [
    ["FRED, Federal Reserve Bank of St. Louis", "https://fred.stlouisfed.org/", "Treasury yields, breakeven inflation and real yields, credit spreads (ICE BofA indices), inflation, jobs and recession indicators.", "Daily", "Free key", [["Fed rates", "../fed-rates/"], ["Recession watch", "../recession-watch/"], ["Dashboards", "../dashboards/"]]],
    ["Release schedules", "", "Publication dates from the Bureau of Labor Statistics, Bureau of Economic Analysis, Census Bureau, Department of Labor, Treasury, ISM, S&P Global, the Conference Board, the University of Michigan, the UK's Office for National Statistics, Eurostat, China's National Bureau of Statistics and central bank, NYSE holidays and Cboe.", "Daily", "Each publisher's own site", [["Economic calendar", "../calendar/"]]],
  ]],
  ["s-cb", "Central banks", [
    ["Federal Reserve", "https://www.federalreserve.gov/", "Policy rate, meeting calendar.", "Daily", "Public", [["Fed rates", "../fed-rates/"], ["Central banks", "../central-banks/"]]],
    ["ECB, Bank of England and Bank of Japan", "", "Policy rates and meeting dates, from each bank's own site or data portal.", "Daily", "Public", [["Central banks", "../central-banks/"], ["Economic calendar", "../calendar/"]]],
    ["Bank for International Settlements", "https://data.bis.org/", "Policy rates of the central banks it follows.", "Daily", "Public", [["Central banks", "../central-banks/"]]],
  ]],
  ["s-world", "International", [
    ["IMF, OECD and World Bank", "", "Ten-year bond yields, growth, inflation, unemployment and three-month interest rates by country.", "Daily check; they publish monthly or quarterly", "Public, no key", [["World", "../world/"], ["FX", "../fx/"]]],
  ]],
  ["s-crypto", "Crypto", [
    ["CoinGecko", "https://www.coingecko.com/", "Live prices, market values, supply and exchange volumes.", "Every 30 minutes", "Free public API", [["Crypto", "../crypto/"]]],
    ["Coin Metrics", "https://coinmetrics.io/", "Daily closing prices back to 2010, and realised volatility.", "Daily", "Free community API", [["Crypto", "../crypto/"], ["Bitcoin", "../crypto/bitcoin/"]]],
    ["mempool.space", "https://mempool.space/", "Bitcoin's hashrate, difficulty, fees and mining pools.", "Daily", "Free public API", [["Bitcoin network", "../crypto/network/"]]],
    ["Deribit", "https://www.deribit.com/", "Bitcoin options and futures.", "Daily", "Free public API", [["Derivatives", "../crypto/derivatives/"]]],
    ["DefiLlama", "https://defillama.com/", "Stablecoins in circulation and value locked in DeFi.", "Daily", "Free public API", [["Stablecoins", "../crypto/stablecoins/"]]],
  ]],
  ["s-alt", "Alternative data", [
    ["Wikimedia", "https://wikimedia.org/", "Daily readers of English Wikipedia articles (people only).", "Every 30 minutes (published daily)", "Free API, contact given as asked", [["Attention", "../hedge-fund-data/attention/"]]],
    ["SEC EDGAR", "https://www.sec.gov/edgar", "Form 4 insider trades and company tickers.", "Every 30 minutes", "Free, contact given as asked", [["Insiders", "../hedge-fund-data/insiders/"]]],
    ["USAspending.gov", "https://www.usaspending.gov/", "Federal contract awards.", "Checked every 30 minutes", "Free API", [["Insiders", "../hedge-fund-data/insiders/"]]],
    ["OpenSky Network and ADS-B Exchange", "https://opensky-network.org/", "Live aircraft positions (OpenSky) and the public aircraft list used to pick out business jets (ADS-B Exchange).", "Every 30 minutes", "Free, no account", [["Business jets", "../hedge-fund-data/jets/"]]],
    ["NASA FIRMS", "https://firms.modaps.eosdis.nasa.gov/", "Fires and heat sources seen by the VIIRS satellite sensors.", "Every 30 minutes", "Free key", [["From orbit", "../hedge-fund-data/orbit/"]]],
    ["CFTC and FINRA", "https://www.cftc.gov/MarketReports/CommitmentsofTraders/", "Commitments of Traders and daily short-sale volume.", "Checked every 30 minutes; published weekly and daily", "Public", [["Positioning", "../hedge-fund-data/positioning/"]]],
    ["EIA and TSA", "https://www.eia.gov/", "US electricity demand by grid, and airport passenger checkpoint numbers.", "Every 30 minutes (hourly and daily data)", "Free key (EIA)", [["Power", "../hedge-fund-data/power/"]]],
    ["Polymarket and Kalshi", "https://polymarket.com/", "Prices and volume of open questions on rates, the economy and markets.", "Every 30 minutes", "Free public APIs", [["Prediction markets", "../hedge-fund-data/predictions/"]]],
    ["IMF PortWatch", "https://portwatch.imf.org/", "Ship transits through chokepoints and port calls, built by the IMF and the University of Oxford from ship signals.", "Checked every 30 minutes; published daily", "Free, no key", [["Ships", "../hedge-fund-data/ships/"]]],
  ]],
  ["s-maps", "Maps and live charts", [
    ["NASA Black Marble (GIBS)", "https://earthdata.nasa.gov/", "The night-time Earth imagery behind the maps.", "Fixed image", "Free to use with credit", [["From orbit", "../hedge-fund-data/orbit/"]]],
    ["TradingView", "https://www.tradingview.com/", "Live quote widgets. Loaded only if you allow it in Cookie settings, because TradingView can set cookies.", "Live", "Free widgets", [["Live markets", "../live-markets/"]]],
  ]],
];
/* each group's colour (r,g,b), and how often a source is read, for the pulse and the stream speed */
const TINT: Record<string, string> = { "s-markets": "120,185,255", "s-econ": "255,214,150", "s-cb": "190,160,255", "s-world": "110,230,210", "s-crypto": "255,170,90", "s-alt": "125,235,176", "s-maps": "255,140,190" };
const rate = (o: string) => /^Live/.test(o) ? "live" : /30 minutes/.test(o) ? "30m" : /^Fixed/.test(o) ? "fixed" : "daily";
const sl = (s: string) => s.toLowerCase().replace(/&/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const row = ([name, url, what, often, , used]: S) => `<li class="srcx-r" id="src-${sl(name)}" data-rate="${rate(often)}">` +
  `<h3 class="srcx-r__name">${url ? `<a href="${url}" rel="noopener">${name}<span aria-hidden="true">↗</span></a>` : name}</h3>` +
  `<p class="srcx-r__what">${what}</p>` +
  `<p class="srcx-r__rate"><i aria-hidden="true"></i>${often}</p>` +
  `<p class="srcx-r__on"><span class="visually-hidden">Used on: </span>${used.map(([t, u]) => `<a href="${u}">${t}</a>`).join("")}</p></li>`;
const nsrc = G.reduce((n, g) => n + g[2].length, 0);
const srcs = `<main id="main" class="page gd ms srcx">
  <div class="wrap">
    ${head('<a href="../methodology/">Methodology</a> · Data sources', "Data sources", "Every outside source behind Feral's figures: what we take from it, how often, and where you'll see it. All of them are free and public.", [`${nsrc} sources in ${G.length} groups`, "No paid data feeds", "Reviewed 6 Dec 2026"])}
    <figure class="srcx-hero" aria-label="A diagram of the ${nsrc} sources feeding Feral">
      <canvas aria-hidden="true"></canvas>
      <img class="srcx-core" src="/assets/feral-mark-dark.png" alt="" width="140" height="160">
      <p class="srcx-tip" aria-hidden="true"></p>
      <figcaption><span>Each point is a source; each stream is Feral reading it.</span><span class="srcx-key"><b class="k-live">Live</b><b class="k-30m">Every 30 minutes</b><b class="k-daily">Daily</b></span></figcaption>
    </figure>
    ${toc([...G.map(([id, t]) => [id, t] as [string, string]), ["s-rules", "How we use them"]])}
    <div class="srcx-body">
      ${G.map(([id, t, list], i) => `<section class="srcx-g" id="${id}" style="--c:${TINT[id]}" aria-labelledby="${id}-h"><header class="srcx-g__head"><span class="srcx-g__n" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span><h2 id="${id}-h">${t}</h2><span class="srcx-g__count">${list.length} ${list.length === 1 ? "source" : "sources"}</span></header><ol class="srcx-rows">${list.map(row).join("")}</ol></section>`).join("\n      ")}
      <section class="srcx-g srcx-rules" id="s-rules" style="--c:255,255,255" aria-labelledby="s-rules-h"><header class="srcx-g__head"><span class="srcx-g__n" aria-hidden="true">${String(G.length + 1).padStart(2, "0")}</span><h2 id="s-rules-h">How we use them</h2></header><ul class="ms-list">
        <li>We keep to each source's published limits on how often it can be asked, and identify ourselves where a source asks us to.</li>
        <li>We don't change a source's figures. Where we calculate something from them, such as a change, an average or the risk barometer, the page or the <a href="../methodology/">Methodology</a> says how.</li>
        <li>Each data page shows the date of its figures. When a source fails, we keep its last good figures and their date.</li>
        <li>Prices from Yahoo Finance may be delayed and are for information only, not for trading.</li>
        <li>If you run one of these sources and want something changed, write to <a href="mailto:hello@feralmarkets.com">hello@feralmarkets.com</a>.</li>
      </ul></section>
    </div>
  </div>
</main>`;
splice("sources/index.html", srcs, "Data sources: Feral", "Every outside source behind Feral's figures, what each one provides, how often it's refreshed and which pages use it.");
{ const f = SITE + "sources/index.html"; let h = readFileSync(f, "utf8");
  if (!h.includes("/assets/js/srcx.js")) h = h.replace('<script src="/assets/js/motion.js"', '<script src="/assets/js/srcx.js" defer></script><script src="/assets/js/motion.js"');
  if (!h.includes("srcx.js")) throw new Error("srcx.js wiring"); writeFileSync(f, h); }
console.log("methodology", M.length, "sections; sources", nsrc);
