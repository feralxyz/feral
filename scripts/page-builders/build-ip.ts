// Builds /interview-prep/ and /interview-simulator/ from content/*.ts. Run: bun build-ip.ts
import { readFileSync, writeFileSync } from "fs";
const SITE = "C:/Users/kaelia/Documents/website/feral/";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const TECH = ["accounting", "valuation", "lbo", "mergers-and-acquisitions", "markets", "rates-and-the-fed", "stock-pitch", "brainteasers-and-mental-maths", "behavioural-and-fit"];
const bank: { id: string; name: string; qs: any[] }[] = (await import("./content/ip-bank.ts")).default;
const tech: Record<string, any> = {};
for (const s of TECH) tech[s] = (await import(`./content/${s}.ts`)).default;

function splice(file: string, main: string, title: string, desc: string, swap: [RegExp, string][]) {
  const f = SITE + file;
  let h = readFileSync(f, "utf8");
  const a = h.indexOf("<main"), b = h.indexOf("</main>") + 7;
  if (a < 0 || b < 7) throw new Error("no main in " + file);
  h = h.slice(0, a) + main + h.slice(b);
  const d = esc(desc), t = esc(title);
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${t}"`)
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${d}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${d}"`);
  for (const [re, to] of swap) { if (!re.test(h) && !h.includes(to)) throw new Error(`${file}: ${re} not found`); h = h.replace(re, to); }
  if (!h.includes("/assets/css/ip.css")) h = h.replace('<link rel="stylesheet" href="/assets/css/redesign.css">', '<link rel="stylesheet" href="/assets/css/redesign.css"><link rel="stylesheet" href="/assets/css/guide.css"><link rel="stylesheet" href="/assets/css/tech.css"><link rel="stylesheet" href="/assets/css/ip.css">');
  if (!h.includes("ip.css")) throw new Error("css wiring failed in " + file);
  writeFileSync(f, h);
}
const qa = (q: any) => `<li><details><summary>${esc(q.q)}${q.l === "a" ? '<span class="tc-lv">Advanced</span>' : ""}</summary><div class="tc-a">${q.a.map((p: string) => `<p>${esc(p)}</p>`).join("")}${q.f ? `<p class="tc-follow"><b>They may follow with:</b> ${esc(q.f)}</p>` : ""}</div></details></li>`;
const nq = bank.reduce((n, d) => n + d.qs.length, 0);

/* ---------- Interview Prep ---------- */
const prep = `<main id="main" class="page gd tc ipx">
  <div class="wrap">
    <header class="page__head gd-head">
      <p class="gd-kick"><a href="../break-into-wall-street/">Getting into finance</a> · Interview prep</p>
      <h1 class="page__title">Markets interview prep</h1>
      <p class="lede">Sales and trading, research and asset management interviews open with “what's going on in markets?” Here's this week in live prices, a frame for your one-minute answer, and the questions each desk asks, with answers.</p>
      <ul class="tc-meta"><li>Prices from the last five trading sessions</li><li>${nq} questions across ${bank.length} desks</li><li>Reviewed 6 Dec 2026</li></ul>
    </header>
    <div class="gd-body">
      <section class="gd-sec" id="ip-week" aria-labelledby="ip-week-h"><p class="gd-n" aria-hidden="true">01</p><h2 id="ip-week-h">This week, in live prices</h2>
        <p class="gd-lede">The moves interviewers are likely to ask about. Highlighted cards moved more than usual for that market. Under each one: the question to be ready for.</p>
        <ul class="ipx-board"><li class="ipx-wait">Loading this week's prices…</li></ul>
        <p class="ipx-when"></p>
        <noscript><p class="ipx-off">Live prices need JavaScript. The questions below work without it.</p></noscript></section>
      <section class="gd-sec ipx-update" id="ip-update" aria-labelledby="ip-up-h" hidden><p class="gd-n" aria-hidden="true">02</p><h2 id="ip-up-h">Your one-minute answer</h2>
        <p class="gd-lede">A frame built from this week's three biggest moves. Fill the highlighted gaps in your own words, then say it out loud against a timer. Under a minute is the goal.</p>
        <div class="ipx-update__body"></div></section>
      <section class="gd-sec" id="ip-bank" aria-labelledby="ip-bank-h"><p class="gd-n" aria-hidden="true">03</p><h2 id="ip-bank-h">Questions by desk</h2>
        <p class="gd-lede">Open a question only after you've answered it out loud. The technical topics, from accounting to the stock pitch, have their own pages in <a href="../break-into-wall-street/#pw-tech">the six-week plan</a>.</p>
        <div class="ipx-tabs" role="tablist" aria-label="Desks" hidden>${bank.map((d, i) => `<button type="button" role="tab" id="ipx-t${i}" aria-controls="ipx-p${i}">${esc(d.name)}</button>`).join("")}</div>
        ${bank.map((d, i) => `<div class="ipx-pane" id="ipx-p${i}" role="tabpanel" aria-labelledby="ipx-t${i}"><h3>${esc(d.name)}</h3><ul class="ipx-qa">${d.qs.map(qa).join("")}</ul></div>`).join("\n        ")}
        <div class="ipx-go"><p>Ready to answer against the clock?</p><a class="tc-b tc-b--show" href="../interview-simulator/">Try the Interview simulator</a></div></section>
      <section class="gd-sec" id="ip-routine" aria-labelledby="ip-ro-h"><p class="gd-n" aria-hidden="true">04</p><h2 id="ip-ro-h">A weekly routine</h2>
        <ol class="gd-steps">
          <li><b>Monday, 15 minutes.</b> Read what moved last week and why. Note three levels: a stock index, the 10-year yield and one asset you follow.</li>
          <li><b>Midweek, 10 minutes.</b> Check the economic calendar for the data that could move markets, and guess the reaction before it comes out.</li>
          <li><b>Friday, 10 minutes.</b> Build your one-minute answer from this page, and say it out loud twice.</li>
          <li><b>Every day, 5 minutes.</b> Answer one question from the bank above without looking, then check.</li>
          <li><b>Before an interview.</b> Refresh the levels that morning. Have one trade idea ready, with the reason the market disagrees and where you'd get out.</li>
        </ol></section>
    </div>
  </div>
</main>`;
splice("interview-prep/index.html", prep, "Markets interview prep: Feral",
  "This week's market moves in live prices, a frame for your one-minute market answer, and the questions sales and trading, research and asset management interviewers ask, with answers.",
  [[/<script src="\/assets\/js\/interview-clock\.js"[^>]*><\/script>/, '<script src="/assets/js/ip.js" defer></script>']]);

/* ---------- Interview simulator ---------- */
const topics = [
  ...TECH.map(s => ({ id: s, name: tech[s].title, href: `../break-into-wall-street/technicals/${s}/` })),
  ...bank.map(d => ({ id: d.id, name: "Markets: " + d.name.toLowerCase(), href: "../interview-prep/#ip-bank" })),
];
const tracks = [
  { id: "ib", chip: "IB", name: "Investment banking", blurb: "Accounting, valuation, LBOs, M&A and fit.", topics: ["accounting", "valuation", "lbo", "mergers-and-acquisitions", "behavioural-and-fit"] },
  { id: "st", chip: "S&T", name: "Sales and trading", blurb: "Markets, rates, mental maths, the desks and fit.", topics: ["markets", "rates-and-the-fed", "brainteasers-and-mental-maths", "behavioural-and-fit", "ip-macro", "ip-equities", "ip-rates", "ip-fx", "ip-commodities", "ip-pitch"] },
  { id: "am", chip: "AM/ER", name: "Asset management and research", blurb: "Accounts, valuation, the stock pitch, markets and fit.", topics: ["accounting", "valuation", "stock-pitch", "markets", "behavioural-and-fit", "ip-macro", "ip-equities", "ip-pitch"] },
];
const qs: any[] = [];
for (const s of TECH) tech[s].qs.forEach((q: any, i: number) => qs.push({ id: `${s}-${i}`, t: s, q: q.q, a: q.a, f: q.f }));
for (const d of bank) d.qs.forEach((q: any, i: number) => qs.push({ id: `${d.id}-${i}`, t: d.id, q: q.q, a: q.a, f: q.f }));
const json = JSON.stringify({ secs: 120, topics, tracks: tracks.map(({ id, name, blurb, topics }) => ({ id, name, blurb, topics })), qs }).replace(/</g, "\\u003c");
const count = (t: string) => qs.filter(q => q.t === t).length;
const cov = topics.map(t => {
  const on = tracks.filter(k => k.topics.includes(t.id));
  return `<tr><th scope="row"><a href="${t.href}">${esc(t.name)}</a></th><td class="num tc-v">${count(t.id)}</td><td>${on.map(k => `<span class="tag">${esc(k.chip)}</span>`).join(" ")}</td></tr>`;
}).join("");
const sim = `<main id="main" class="page gd tc ipx">
  <div class="wrap">
    <header class="page__head gd-head">
      <p class="gd-kick"><a href="../break-into-wall-street/">Getting into finance</a> · Practice</p>
      <h1 class="page__title">Interview simulator</h1>
      <p class="lede">A timed mock interview you answer out loud. Pick a track and a length. Each question gets two minutes; then you see a model answer and mark yourself honestly. The ones you miss come back first next time.</p>
      <ul class="tc-meta"><li>${qs.length} questions</li><li>3 tracks</li><li>Nothing you say is recorded</li></ul>
    </header>
    <div class="gd-body">
      <section class="gd-sec" id="isim" aria-labelledby="isim-h" hidden><h2 class="visually-hidden" id="isim-h">Mock interview</h2>
        <div class="sim-view" aria-live="polite"></div>
        <p class="sim-local">Your ratings and best scores stay in this browser. <button type="button" class="tc-reset" id="isim-clear">Clear them</button></p></section>
      <section class="gd-sec sim-nojs"><p class="gd-lede">The simulator needs JavaScript. Every question and answer is also on <a href="../break-into-wall-street/#pw-tech">the technicals pages</a> and in <a href="../interview-prep/#ip-bank">Interview prep</a>.</p></section>
      <section class="gd-sec" id="isim-how" aria-labelledby="isim-how-h"><p class="gd-n" aria-hidden="true">01</p><h2 id="isim-how-h">Get the most from it</h2>
        <ol class="gd-steps">
          <li><b>Say it out loud.</b> Thinking an answer is much easier than saying one. Stand up if you can.</li>
          <li><b>Respect the clock.</b> Most answers should end well before two minutes. Going over is a habit to break now.</li>
          <li><b>Mark yourself strictly.</b> “Nailed it” means you'd be happy if the interviewer heard exactly that.</li>
          <li><b>Go to the source.</b> After each interview, open the topic page for anything you missed and read the ideas behind it.</li>
          <li><b>Record yourself once a week.</b> On your own phone. Listen for filler words and answers that wander.</li>
        </ol></section>
      <section class="gd-sec" id="isim-cov" aria-labelledby="isim-cov-h"><p class="gd-n" aria-hidden="true">02</p><h2 id="isim-cov-h">What each track covers</h2>
        <div class="tc-ex__wrap"><table class="tc-ex"><thead><tr><th scope="col">Topic</th><th scope="col" class="num tc-v">Questions</th><th scope="col">Tracks</th></tr></thead><tbody>${cov}</tbody></table></div></section>
      <script type="application/json" id="sim-data">${json}</script>
    </div>
  </div>
</main>`;
splice("interview-simulator/index.html", sim, "Interview simulator: Feral",
  "A timed mock interview for banking, sales and trading and asset management: answer out loud, compare with a model answer, mark yourself, and see where to practise next.",
  [[/<script src="\/assets\/js\/interview-sim\.js"[^>]*><\/script>/, '<script src="/assets/js/sim.js" defer></script>']]);
console.log("prep", nq, "questions; simulator", qs.length, "questions");
