// New introductions and section text for Feral's section pages, written from scratch.
// Each entry: the page(s), the start of the old element's text (tags stripped, entities as in the file),
// and the new inner HTML. Applied by scripts/apply-intros.ts; safe to run again.

export type Intro = { f: string[]; p: string; n: string };

const R = (f: string | string[], p: string, n: string): Intro => ({ f: Array.isArray(f) ? f : [f], p, n });

// The home page statement animates word by word.
const words = (s: string) => s.split(" ").map((w) => `<span class="w">${w}</span>`).join(" ");

export const INTROS: Intro[] = [
  // Home
  R("index.html", "What moved, and why. Every trading day", words("The day's markets in plain words, each weekday once New York has shut.")),
  R("index.html", "What moved, and why, after every New York close.", "Each weekday after the New York close: the moves, and the reasons behind them."),
  R("index.html", "Watch the world, not the screen.", "Signals from the real economy."),
  R("index.html", "Ships, satellites, private jets, power grids and insiders", "Eight feeds from beyond the price screen, from tanker routes and corporate jets to grid load and insider filings, refreshed every half hour."),
  R("index.html", "The events that move markets.", "What's on the schedule."),
  R("index.html", "Every coin, around the Earth.", "Crypto, mapped."),
  R("index.html", "One session. Eight minutes. Every day.", "A trading game, once a day."),
  R("index.html", "Trade it before your coffee cools.", "Eight minutes of a market that never happened."),
  R("index.html", "One session each weekday. Climb the divisions", "A fresh invented session every weekday. Rise through the divisions or set up a league with friends. No cost."),
  R("index.html", "On the record, every trading day.", "The latest close notes."),

  // Application tracker
  R("application-tracker/index.html", "Your applications in one place", "One board for the whole search: programmes you plan to apply for, applications sent, interviews and offers, each with its deadline, next step, contacts and notes."),
  R("application-tracker/index.html", "Its storage is blocked or full", "Storage is blocked or full here (a private window, or site data switched off), so anything you add disappears when the page closes or reloads. Export a copy before leaving."),
  R("application-tracker/index.html", "Add a programme from the Recruiting calendar and it comes with", "Pick a programme from the Recruiting calendar and it arrives with the closing date the firm has posted. If no date is out yet, the card shows the window the calendar expects, rolling review, or Not announced. Every date can be edited, and dates you change are marked as yours. For anything not on the calendar, add your own entry with a firm and a role."),
  R("application-tracker/index.html", "Move each application through To apply", "Use the Status menu to move a card from To apply to Applied, Interview and Offer. Each column puts the closest date at the top, and deadlines less than two weeks away count down, as they do on the calendar. Open Details to record when you applied, the next step and its date, the people you are in touch with, and your notes."),
  R("application-tracker/index.html", "What you enter is saved in this browser's storage", "Entries live in this browser's storage on this device and nowhere else. Nothing goes to Feral or anyone: the tracker has no account and no server, and the page loads nothing from other sites. Clearing this site's data, or closing a private window, erases them. To keep a copy or switch devices, export a file here and import it on the other device."),

  // Calendar
  R(["calendar/index.html"], "Releases, central banks, market structure and the earnings of the largest companies in the US, Europe and Asia", "Five weeks of what's scheduled: economic releases, central bank decisions, index and options dates, and results from the biggest companies in the US, Europe and Asia. Times shown for New York and Madrid."),
  R(["calendar/index.html", "calendar/week/*/index.html"], "Every date and time comes from the publisher", "Dates and times are taken from each publisher's own schedule, and every actual figure links to the release it came from. Previous is the last number published; Actual is the first print, captured within a week of release. There are no consensus forecasts for economic data, because no free source is dependable enough. If a source fails, its last good copy is kept and dated."),
  R(["calendar/index.html", "calendar/week/*/index.html"], "Earnings are the next report of the companies", "The earnings rows cover the next results from four groups: the S&amp;P 500 and S&amp;P MidCap 400 (membership from State Street's SPY and MDY holdings), the STOXX Europe 600 (membership from the iShares fund that tracks it), and the 600 biggest companies, by dollar market cap and one listing each, across Japan, Taiwan, South Korea, Hong Kong, mainland China and India. Yahoo Finance supplies market caps, dates and earnings per share. For a company, Previous is the analysts' average EPS estimate for the quarter and Actual is the EPS the company reports on its own adjusted basis, as Yahoo shows it on results day, both in the reporting currency and only where Yahoo has them. Estimated dates are labelled as such, and a report time is never guessed when Yahoo leaves it out or gives exactly the market close. The report type comes from the periods the company reports EPS for and is dropped when that is unclear. First session shows the share's close-to-close move on the first full session after the results (the next session if no time is given), beside its benchmark that day: S&amp;P 500, STOXX Europe 600, Nikkei 225, TAIEX, KOSPI, Hang Seng, CSI 300 or Nifty 50."),

  // Careers and Research maps
  R("careers/index.html", "For students breaking into markets.", "Everything for getting a first job in markets, on one board. Drag the sections into any order; pinch with two fingers to zoom."),
  R("research-map/index.html", "What happened and why, on the record.", "The notes, charts and indicators that explain each session. Drag the sections into any order; pinch with two fingers to zoom."),
  R("tools-map/index.html", "20 tools and simulators that run in your browser", "Twenty calculators and games, all running in your browser, plus the daily leagues."),

  // Central banks
  R("central-banks/index.html", "38 central banks: each policy rate and its last move.", "Policy rates for 38 central banks, with the most recent change at each."),
  R("central-banks/index.html", "Each bank's policy rate, its last change and the day", "Where each rate stands, when it last moved, and when the next decision is due."),
  R("central-banks/index.html", "Each rate as it stood every day.", "The daily history of each rate. For the Fed, the line follows the top of the target range."),
  R("central-banks/index.html", "Every central bank the BIS follows", "All the central banks the BIS tracks: the current rate, the latest move, and how many hikes and cuts each has made since 2015."),
  R("central-banks/index.html", "Each bank sets one rate that steers", "Every bank here uses a single rate to guide what banks charge each other overnight. For the Fed it is a target range for the federal funds rate. The ECB works through its deposit facility rate, the interest it pays banks on overnight deposits. The Bank of England sets Bank Rate. The Bank of Japan has aimed at the overnight call rate since March 2024; between 2016 and then it charged −0.1% on some of the reserves banks keep with it."),
  R("central-banks/index.html", "A move is the change from the level before", "A move is measured in basis points from the previous level; 100 basis points make one percentage point. It is dated to the day the new rate applies in each series: for the Fed the day after the decision, for the ECB usually the Wednesday after, and for the Bank of England the day of the decision itself."),
  R("central-banks/index.html", "The Fed's target range from the Federal Reserve via FRED", "Sources: the Fed's target range from the Federal Reserve via FRED (DFEDTARU and DFEDTARL); the ECB's deposit facility rate from the ECB Data Portal, which lists each change, falling back to FRED (ECBDFR) if the portal is down; Bank Rate from the Bank of England's database (IUDBEDR), with the BIS in reserve; the Bank of Japan's rate from the BIS policy rate series (WS_CBPOL). Meeting dates come from each bank's own calendar, the same pages the economic calendar uses. Updated every weekday; if a source doesn't respond, its last figures stay up with their date."),

  // Chart of the day
  R("chart-of-the-day/index.html", "One chart from each session's close note", "Every session, the chart from the close note that stood out most, with one line on what it shows and one from the note itself."),
  R("chart-of-the-day/index.html", "Each session's chart comes from its close note", "How the chart is picked: the close note has six candidate charts (S&amp;P 500 sectors, global equity indices, currencies, commodities, volatility indices and digital assets). For each, the median move of its instruments that day is divided by the same median over its previous 20 sessions, and the highest ratio is chosen. Charts with fewer than three instruments that day are skipped. When there is no history to compare with, as on the very first session, the sectors chart is used; if none of the six can be drawn, the fallback order is the day's moves, the watchlist's biggest risers and fallers, the Treasury curve, then credit. Only notes published up to that session are used, so a chart never changes after it appears."),
  R("chart-of-the-day/index.html", "The first line under the chart is built", "The first line under each chart is generated from its own figures. The second is quoted unchanged from the note's text next to the chart: its first sentence with no figures in it, or simply its first sentence if all of them have figures. For information only. Not investment advice."),

  // Companies
  R("companies/index.html", "2,100 companies: the S&amp;P 500", "About 2,100 companies, ordered by dollar market value: the S&amp;P 500 and S&amp;P MidCap 400, the STOXX Europe 600, and the 600 biggest across six Asian markets, the same set the earnings calendar tracks. Each one has its own page covering valuation, peers, where revenue comes from and how the shares have done against their market. Search also reaches any other company listed in the US."),

  // Contact
  R("contact/index.html", "Questions, corrections or ideas for Feral", "Spotted a mistake, have a question or want to suggest something? Get in touch."),

  // Crypto hub
  R("crypto/index.html", "Where the coins trade, what they are worth and how their networks run.", "Crypto prices, the exchanges they trade on, and the health of the networks underneath."),
  R("crypto/index.html", "The crypto market, on the record.", "The crypto market at a glance."),
  R(["crypto/index.html", "crypto/prices/index.html"], "The hundred largest coins: what they are worth and how they moved.", "The top hundred coins by value, and how each has moved."),
  R(["crypto/index.html", "crypto/bitcoin/index.html"], "The price since 2010, its halvings and great falls", "Bitcoin's price from 2010, through each halving and crash, compared with stocks, gold, the dollar and bonds."),
  R(["crypto/index.html", "crypto/exchanges/index.html"], "Where the coins trade, and what they are worth.", "The exchanges, their volumes and the coins they list."),
  R(["crypto/index.html", "crypto/derivatives/index.html"], "How much the market expects Bitcoin to move", "Options and futures: the swings traders expect in Bitcoin, the cost of leverage and where open positions cluster."),
  R(["crypto/index.html", "crypto/network/index.html"], "Where Bitcoin's network lives, how much power guards it", "Bitcoin's network: where its nodes run, the computing power securing it and the fees to use it."),
  R(["crypto/index.html", "crypto/stablecoins/index.html"], "The dollars that live on blockchains", "Stablecoins and DeFi: on-chain dollars, their issuers, and the money deployed in lending and trading protocols."),

  // Dashboards hub
  R(["dashboards/index.html"], "Interactive views across rates, equities, macro and cross-asset.", "Nine live charts covering rates, stocks, the economy and how markets move together. Open one to see its full history."),
  R("markets/index.html", "Interactive views across rates, macro, equities and cross-asset.", "Nine live charts covering rates, stocks, the economy and how markets move together."),

  // Fed & Rates
  R(["fed-rates/index.html", "markets/index.html"], "The policy rate, the Treasury curve and what markets price", "Where the Fed has rates, the shape of the Treasury curve, and what traders expect from the next meetings."),
  R("fed-rates/index.html", "The Fed's target range, the rate banks actually lend at", "The target range, the overnight rate banks actually pay, and the date of the next decision."),
  R("fed-rates/index.html", "Probabilities for the next meeting and the expected rate", "Odds for the next decision, and the rate futures imply after each meeting ahead."),
  R("fed-rates/index.html", "Yields from 1 month to 30 years.", "Treasury yields from one month out to thirty years, today against a week, a month and a year earlier."),
  R("fed-rates/index.html", "10-year less 2-year (2s10s) and 10-year less 3-month", "Two curve spreads: 10-year minus 2-year (2s10s) and 10-year minus 3-month (3m10y). Shading marks periods when the curve was inverted."),
  R("fed-rates/index.html", "The fed funds rate beside CPI and core PCE", "The fed funds rate set against inflation (CPI and core PCE, year on year) and the jobless rate."),
  R("fed-rates/index.html", "The 10-year TIPS yield (the real rate)", "The real 10-year rate from TIPS, and the inflation priced in over 5 years, 10 years, and the 5 years starting 5 years out."),
  R("fed-rates/index.html", "The FOMC sets a target range for the overnight rate eight times", "The FOMC meets eight times a year to set a target range for the overnight rate. Each fed funds future pays out on the average effective rate over its month, so the step from one month's contract to the next shows what traders expect a meeting to do. When short-term yields sit above long-term ones the curve is inverted; both spreads shown went negative ahead of most US recessions since the 1970s, though the delay has varied a lot. The real yield is a Treasury's return after inflation, and the breakeven is the inflation rate at which ordinary and inflation-protected Treasuries would earn the same."),
  R("fed-rates/index.html", "Treasury par yields and real yields from the US Treasury", "Sources: par and real yields from the US Treasury, with FRED as a fallback (FRED publishes the curve a day later, so the Treasury comes first); spreads, the fed funds rate, inflation, unemployment and breakevens from FRED; the target range from the Federal Reserve via FRED, and meeting dates from the Fed's calendar. Meeting odds are Feral's own calculation from CBOT 30-day fed funds futures, using the method CME Group publishes: each contract settles on the month's average effective rate, so removing the days before a decision leaves the rate expected after it. Futures include a risk premium, so read them as a guide to expectations rather than a forecast. Futures and intraday yields refresh every 15 minutes during NYSE hours; everything else daily. Data older than two years is plotted weekly."),
  R("fed-rates/index.html", "The night view at the top", "Header image: night lights from Solar System Scope (CC BY 4.0), based on NASA imagery, over NASA's Blue Marble. FOMC voters follow the committee's annual rotation among the regional Reserve Banks."),

  // FX
  R(["fx/index.html"], "The dollar, the G10 majors and thirty more currencies: a daily analysis", "The dollar against the G10 and nearly thirty other currencies: a written analysis after each US close, plus the latest moves."),
  R("markets/index.html", "The dollar, the G10 majors and thirty more currencies", "The dollar against the G10 and nearly thirty other currencies, with a written analysis after each US close."),
  R("fx/index.html", "Each currency's move against the dollar (up is a stronger currency)", "How each currency has moved against the dollar (higher means stronger), plotted against its 3-month interbank rate minus the US rate. Currencies that yield more than the dollar sit further right."),

  // Hedge fund data
  R("hedge-fund-data/index.html", "What ships, jets, satellites, filings, bets and readers show", "Alternative data: what shipping, private jets, satellites, filings, prediction markets and reader interest reveal before prices catch up."),

  // Lab
  R("lab/index.html", "Interactive quant tools.", "Calculators for options, bonds, risk and valuation. Adjust any input and the answer updates instantly. Everything is worked out in your browser, and nothing you type is stored or sent."),
  R("lab/index.html", "A momentum regime backtest is in development.", "More tools are on the way; new ones are announced in the daily note."),

  // Leagues
  R(["leagues/index.html"], "One hidden session of the market a day", "Every weekday, one invented market session, the same for every player, and one go each. You score by how far you beat that session's market."),
  R("leagues/index.html", "When a week closes, the first five of every group go up", "At the end of each week, the top five in every group move up a division and the bottom five move down. Only your best four sessions of the five count, so missing a day costs nothing."),
  R("leagues/index.html", "The month and the year add up every daily session played.", "Monthly and yearly tables total every session you play. Today's table stays hidden until you have played, so no one sees scores before trading."),
  R("leagues/index.html", "The session.", "<b>The session.</b> Each weekday the server makes up a market day: prices that never existed, for the S&amp;P 500, seven other markets and fifty big companies. Everyone gets the same type of day (how jumpy it is, whether it trends, whether news hits), but your price path is your own. You play it once in the <a class=\"lg-lnk\" href=\"../simulators/trading-simulator/\">Trading Simulator</a>, with $100,000 of paper money from the open to the close."),
  R("leagues/index.html", "Nobody sees it first.", "<b>No peeking.</b> The server releases the session one minute at a time on its own clock: a five-minute candle every six seconds, roughly eight minutes in total, and it can't be paused. Minutes still to come exist only on the server, and a second account would get a different path."),
  R("leagues/index.html", "The score.", "<b>The score.</b> Your session return minus the S&amp;P 500's, in points. Simply holding the index from open to close scores zero. Extra leverage doesn't help on its own: it magnifies losses as much as gains."),
  R("leagues/index.html", "The fills.", "<b>The fills.</b> Orders go to the server, which fills them at the opening price of the following minute, a price no one has seen yet, and scores you from those fills. Stops and limits trigger when their price is reached and fill the same way. If you close the tab the session keeps going and is scored at the end with whatever you held."),
  R("leagues/index.html", "Divisions.", "<b>Divisions.</b> There are five: Pup, Prowler, Hunter, Alpha and, at the top, Feral. Each week you're placed in a group of 30. Weeks run Monday to Friday and your best four sessions count; at the end, the top five go up and the bottom five go down."),
  R("leagues/index.html", "Bots.", "<b>Bots.</b> Every group has 30 places. Empty places are filled by bots, labelled \"bot\" wherever they show up. They finish slightly above or below the market each day, and one drops out whenever a player joins."),
  R("leagues/index.html", "Your leagues.", "<b>Your leagues.</b> Create one, share the link, and your scores form a private table: today, this week, this month, this year. Up to 50 players per league."),
  R("leagues/index.html", "Records and honours.", "<b>Records and honours.</b> Each player has a page listing their sessions and weeks. When a league day ends, anyone can replay any session from it trade by trade; the day's best is on the first tab. Each month is a season, and the monthly and yearly champions are listed in Honours."),
  R("leagues/index.html", "Fair play.", "<b>Fair play.</b> A league's creator can remove members from it. Feral can ban a player from the leagues, which deletes their scores."),
  R("leagues/index.html", "Your name.", "<b>Your name.</b> You pick a public name the first time you play. Your email is never shown, and deleting your account on the Account page removes your name and scores."),
  R("leagues/index.html", "The card shows your public name, your place and your points.", "The card carries your public name, your rank and your score. Nothing gets posted automatically: each button opens the network with the text and link filled in. For Instagram or TikTok, save the image and upload it yourself."),

  // Live markets
  R("live-markets/index.html", "Indices, shares, currencies, commodities, bonds and crypto as they trade, on TradingView", "Live prices for indices, shares, currencies, commodities, bonds and crypto, on TradingView charts."),
  R("markets/index.html", "Indices, shares, currencies, commodities, bonds and crypto as they trade, with charts", "Live prices for indices, shares, currencies, commodities, bonds and crypto, with charts, top movers and a screener."),

  // Markets hub
  R("markets/index.html", "Prices, rates and what is coming.", "Prices, rates and the week ahead."),
  R("markets/index.html", "Releases, central banks, market structure and the earnings of the largest companies, in New York time.", "Economic releases, central bank decisions and results from the biggest companies, in New York time."),
  R("markets/index.html", "Fifty markets on the same eight measures: how their stock markets and currencies have done, side by side.", "Fifty countries compared on the same eight measures, from stock returns to inflation."),
  R("markets/index.html", "2,100 companies across the US, Europe and Asia", "About 2,100 companies in the US, Europe and Asia, each with a page of its own figures."),

  // Recession watch
  R("recession-watch/index.html", "The most watched US recession indicators", "The US recession signals people watch most, each with its latest value, its full history against past recessions, and where it comes from."),
  R("recession-watch/index.html", "Each indicator against its own published definition", "Each signal measured against its own official threshold, or a note where none exists. Changes compare with the reading about a month earlier."),
  R("recession-watch/index.html", "The 10-year Treasury yield less the 3-month", "10-year Treasury yield minus the 3-month bill, in basis points. Below zero means the curve is inverted."),
  R("recession-watch/index.html", "How far the 3-month average of the unemployment rate", "The gap, in percentage points, between the 3-month average jobless rate and its low over the previous year, using figures as first published. The rule is triggered at 0.50."),
  R("recession-watch/index.html", "First claims for unemployment benefits each week", "New weekly claims for unemployment benefit, seasonally adjusted, in thousands, alongside the 4-week average."),
  R("recession-watch/index.html", "The yield on Moody's seasoned Baa corporate bonds", "The yield on Moody's Baa corporate bonds, the bottom rung of investment grade, minus the 10-year Treasury yield, in basis points."),
  R("recession-watch/index.html", "A weekly index of US money, debt and equity markets", "A weekly gauge of US money markets, debt, equities and banks. Zero is the average since 1971; readings above zero mean tighter conditions than usual."),
  R("recession-watch/index.html", "The curve is inverted when 3-month bills yield more", "The curve inverts when 3-month bills pay more than 10-year notes, which has happened ahead of most US recessions since the 1970s, after delays that have varied widely. The Sahm rule signals a recession once the 3-month average jobless rate is 0.50 points or more above its lowest 3-month average in the prior year; this version uses the rate as originally reported. Initial claims count people filing a first unemployment claim each week, and the 4-week average evens out the week-to-week noise. The Baa spread is the extra yield investors want for holding the lowest-rated investment-grade company bonds instead of the 10-year Treasury. The Chicago Fed's index is positive when financial conditions are tighter than average and negative when looser, as the Chicago Fed defines it."),
  R("recession-watch/index.html", "No indicator here is a forecast", "None of these is a forecast, and the page doesn't make one: no odds, no verdict. Signals like these have warned of recessions that never came and been slow to spot others. Claims and the Baa spread have no official trigger level. The NBER declares recessions months after they begin, so the latest months are never shaded. Claims get revised; the page shows the most recent published figures."),
  R("recession-watch/index.html", "All series from FRED", "Every series comes from FRED: T10Y3M (Federal Reserve Treasury yields), SAHMREALTIME (BLS unemployment rate), ICSA and IC4WSA (US Department of Labor), BAA10Y (Moody's Baa corporate yield minus the 10-year Treasury), NFCI (Federal Reserve Bank of Chicago) and USREC (NBER). Charts begin in 1970, or when the series starts if later. Daily data older than two years is plotted weekly. Updated every weekday; if a series doesn't respond, its last figures stay with their date."),

  // Recruiting calendar
  R("recruiting-calendar/index.html", "When US banks, boutiques, asset managers", "Opening and closing dates for internships and graduate programmes at US banks, boutiques, asset managers, hedge funds and trading firms."),
  R("recruiting-calendar/index.html", "Every date comes from the firm's own careers site", "Dates are taken from each firm's careers site or the job posting, on the day shown. Rows marked \"Not yet re-checked\" haven't been revisited by hand, so confirm them on the firm's site before relying on them. A confirmed date is one the firm itself publishes. If a firm hasn't announced this cycle's dates, the expected window is based on when the same programme opened last cycle, with a note on what that's based on, and it switches to confirmed once the firm posts it. Rolling means applications are reviewed as they come in, with no stated deadline. Plenty of programmes fill up early, so apply within the first few weeks of opening. Each row links to the application page."),

  // Reports and research
  R("reports/index.html", "Every US trading day, after the close.", "A note after every US session closes. Weekly reviews and longer research live in the Research Library."),
  R("research/index.html", "Every point of light is a report.", "Each dot of light is one report. Click it to open the PDF."),
  R("research/index.html", "Every Friday after the close: what moved across asset classes", "Published each Friday after the close: the week across every asset class, and what's coming next."),
  R("research/index.html", "Earlier reviews are listed here", "Past reviews appear here as new ones come out."),
  R("research/index.html", "Deeper work on a theme, an asset class or a company", "Longer pieces on a theme, an asset class or a single company, released when they're done."),

  // Simulators hub
  R("simulators/index.html", "Play through real market history and test your decisions.", "Games built on real market history that put your decisions to the test. They all run in your browser and your results stay on your device. The Trading Simulator's daily session doubles as the league game."),

  // World
  R(["world/index.html"], "Fifty markets on the same eight measures: how their stock markets and currencies have done, how volatile", "Fifty countries compared on eight measures: stock market and currency returns, volatility, government borrowing costs, and how fast each economy is growing, how fast prices are rising and how many people are out of work."),
  R("world/index.html", "Each axis runs from the lowest figure among the 50 markets", "Every axis starts at the lowest value among the 50 countries in the middle and ends at the highest on the rim."),
  R("world/index.html", "Each spoke is one measure", "Each spoke is a single measure, stretched from the lowest value among the 50 countries at the centre to the highest at the rim, so all countries share one scale. Further out means a bigger number, not a better one: more volatility, inflation or unemployment also points outward. A gap in an outline is a missing figure; nothing is estimated to fill it."),
  R("world/index.html", "Stock market and currency figures are daily.", "Stock and currency numbers update daily. Economic data is released monthly or yearly, and late, so each value shows its own date in the comparison table, and two countries may be compared on different periods."),
  R("world/index.html", "The globe.", "<b>The globe.</b> The land and night lights are NASA's Blue Marble and Black Marble images (NASA Earth Observatory, Visible Earth), in grey, with country borders from Natural Earth. Each country is shaded by its index's last session, and arcs link markets whose weekly returns over the past year have a correlation of 0.45 or higher. Rings show exchanges during their normal trading hours, ignoring public holidays."),
];

// Search and link-preview descriptions (meta description, og:description, twitter:description).
export const META: Record<string, string> = {
  "index.html": "Feral explains the markets each weekday after the New York close, with live dashboards, an economic calendar, quant tools, trading games, research and a guide to starting a career in finance.",
  "application-tracker/index.html": "A private board for internship and graduate applications in finance: deadlines from the Recruiting calendar, status, contacts and notes, stored only in your browser.",
  "calendar/index.html": "Five weeks of scheduled economic releases, central bank decisions, index and options dates, and results from the biggest companies in the US, Europe and Asia.",
  "careers/index.html": "Everything for a first job in markets: interview prep, a mock interview, a guide to the roles, recruiting dates, firm profiles and an application tracker.",
  "central-banks/index.html": "Policy rates for 38 central banks, including the Fed, the ECB, the Bank of England and the Bank of Japan: the current level, the latest move and the next decision.",
  "chart-of-the-day/index.html": "The standout chart from each Feral close note, with one line on what it shows and one from the note, archived by date.",
  "companies/index.html": "About 2,100 companies across the US, Europe and Asia, each with its valuation, peers, revenue mix and share performance.",
  "contact/index.html": "How to reach Feral with a question, a correction or an idea.",
  "crypto/index.html": "Crypto prices, the exchanges they trade on, derivatives, Bitcoin's network, and stablecoins and DeFi.",
  "dashboards/index.html": "Nine live charts covering rates, stocks, the economy and how markets move together, each with its source and date.",
  "fed-rates/index.html": "Where the Fed has rates, meeting odds from fed funds futures, the Treasury curve and its spreads, inflation, jobs and real rates.",
  "fx/index.html": "The dollar against the G10 and nearly thirty other currencies, with a written analysis after each US close and the latest moves.",
  "hedge-fund-data/index.html": "Alternative data: shipping, private jets, satellites, power, insider filings, positioning, prediction markets and reader interest.",
  "lab/index.html": "Eleven calculators for options, bonds, risk, portfolios and valuation, all running in your browser with nothing stored or sent.",
  "leagues/index.html": "A daily trading game: one invented session for everyone, five divisions with weekly promotion and relegation, and private leagues with friends.",
  "live-markets/index.html": "Live prices and charts for indices, shares, currencies, commodities, bonds and crypto, with movers, heatmaps and a screener. Market data by TradingView.",
  "markets/index.html": "Prices, rates and the week ahead: dashboards, the Fed, the economic calendar, fifty countries, currencies and 2,100 companies.",
  "recession-watch/index.html": "The main US recession signals: the 10-year minus 3-month curve, the Sahm rule, jobless claims, the Baa spread and the Chicago Fed's conditions index, with NBER recessions shaded.",
  "recruiting-calendar/index.html": "Opening and closing dates for finance internships and graduate programmes at US banks, boutiques, asset managers, hedge funds and trading firms.",
  "reports/index.html": "Every Feral close note: a short written account of each US trading session, published after the close.",
  "research-map/index.html": "The notes, charts and indicators that explain each session: the close note, research, chart of the day, central banks, recession watch and market history.",
  "research/index.html": "Feral's weekly market reviews and longer research, as PDFs.",
  "simulators/index.html": "Ten browser games built on market history: Trading Simulator, Trade the History, Panic Test, Guess the Fed, Portfolio Builder, Your fund and more.",
  "tools-map/index.html": "Twenty calculators and market games that run in your browser, plus the daily trading leagues.",
  "world/index.html": "Fifty countries compared on eight measures: stock and currency returns, volatility, bond yields, growth, inflation and unemployment, each with its source and date.",
};

INTROS.push(
  R("hedge-fund-data/index.html", "Ships, satellites, jets, readers, bets, positions, filings and the power grid", "The sort of data hedge funds pay for, from tanker routes and satellites to jets, reader interest, prediction markets, positioning, filings and grid load, built here from public sources."),
);
