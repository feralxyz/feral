// Puts the episode texts in scripts/episodes.ts on the market-history pages, in the Trade the History and
// Panic test simulators' episode lists and in the site search, and keeps the pages' shared wording.
//   bun scripts/apply-episodes.ts
import { readdirSync, readFileSync, writeFileSync } from "fs";
import { EPISODES } from "./episodes.ts";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const text = (m: string, from: string) => (EPISODES[m] ?? (m === "nasdaq" ? EPISODES.sp500 : undefined))?.[from];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/* the shared wording */
const LEDE_EP = "How the S&amp;P 500 moved through these years: the fall from peak to low, how long the way back took, and the story behind it.";
const LEDE_IX = "Every stage of the S&amp;P 500 since 1928, in 36 episodes: how far it fell, how long the way back took, and what was going on.";
const HOW = `<p>Every figure comes from the S&amp;P 500's daily closing prices, without dividends; before March 1957 that means its forerunner, the S&amp;P 90. An episode's fall is the biggest drop from a close to any later close inside the episode, measured from the highest close before that low. Three episodes reach outside their own dates because their story does: the Great Depression is measured from the 1929 peak, Sputnik and the 1957 recession from the 1956 high, and the Volcker squeeze to the low of August 1982. Months are calendar months, rounded. “Back at the peak” is the first close at or above the old peak.</p><p>The story beside each episode is Feral's own summary; the same words appear at the end of a game of <a href="REL/simulators/trade-the-history/">Trade the History</a>. For information only, not investment advice.</p>`;
const PLAY = (from: string) => `<p>Trade the History drops you into ${MONTHS[+from.slice(5, 7) - 1]} ${from.slice(0, 4)} with $$100,000 of paper money and replays the next two years a day at a time. Trade the S&amp;P 500 and the other markets open back then, long or short, and see whether you can beat simply holding the index.</p>`;

let n = 0;
function swap(h: string, re: RegExp, to: string, what: string) {
  if (!re.test(h)) throw new Error("not found: " + what);
  n++; return h.replace(re, to);
}

/* the episode pages */
const MH = ROOT + "market-history/";
for (const d of readdirSync(MH, { withFileTypes: true })) {
  if (!d.isDirectory()) continue;
  const f = MH + d.name + "/index.html";
  let h = readFileSync(f, "utf8");
  /* the game starts a little before the episode; the episode is the one starting in the folder's year */
  const from = (h.match(/trade-the-history\/\?m=sp500&amp;g=(\d{4}-\d{2})/) || [])[1];
  const key = Object.keys(EPISODES.sp500).find(k => k.startsWith(d.name.slice(0, 4)));
  const t = key && EPISODES.sp500[key];
  if (!t || !from) throw new Error("no text or game start for " + d.name);
  h = swap(h, /(<section aria-labelledby="mh-what"><h2 id="mh-what">What happened<\/h2>)[\s\S]*?(<\/section>)/, `$1<p>${esc(t)}</p>$2`, d.name + " what");
  h = swap(h, /(<main[\s\S]*?<p class="lede">)[^<]*(<\/p>)/, `$1${LEDE_EP}$2`, d.name + " lede");
  h = swap(h, /(<section aria-labelledby="mh-play"><h2 id="mh-play">Play it<\/h2>)<p>[\s\S]*?<\/p>(<p class="mh__acts">)/, `$1${PLAY(from)}$2`, d.name + " play");
  h = swap(h, /(<section aria-labelledby="mh-how"><h2 id="mh-how">)[^<]*(<\/h2>)[\s\S]*?(<\/section>)/, `$1How the figures are measured$2${HOW.replace("REL", "../..")}$3`, d.name + " how");
  writeFileSync(f, h);
}
{ const f = MH + "index.html"; let h = readFileSync(f, "utf8");
  h = swap(h, /(<main[\s\S]*?<p class="lede">)[^<]*(<\/p>)/, `$1${LEDE_IX}$2`, "index lede");
  h = swap(h, /(<section aria-labelledby="mh-how"><h2 id="mh-how">)[^<]*(<\/h2>)[\s\S]*?(<\/section>)/, `$1How the figures are measured$2${HOW.replace("REL", "..")}$3`, "index how");
  h = h.replace(/(<meta name="description" content=")[^"]*"/, `$1Every stage of the S&amp;P 500 since 1928: how far it fell, how long it took to recover, and what was going on, in 36 episodes."`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1Every stage of the S&amp;P 500 since 1928: how far it fell, how long it took to recover, and what was going on, in 36 episodes."`);
  writeFileSync(f, h); }

/* the simulators' episode lists */
for (const p of ["simulators/trade-the-history/index.html", "simulators/panic-test/index.html"]) {
  const f = ROOT + p; let h = readFileSync(f, "utf8");
  const i = h.indexOf('"episodes":{'); if (i < 0) throw new Error("no episodes in " + p);
  let depth = 0, j = i + 11;
  for (; j < h.length; j++) { if (h[j] === "{") depth++; else if (h[j] === "}" && !--depth) break; }
  const eps = JSON.parse(h.slice(i + 11, j + 1));
  for (const m of Object.keys(eps)) for (const e of eps[m]) {
    const t = text(m, e.from); if (!t) throw new Error(`no text for ${m} ${e.from}`);
    e.text = t; n++;
  }
  h = h.slice(0, i + 11) + JSON.stringify(eps).replace(/</g, "\\u003c") + h.slice(j + 1);
  writeFileSync(f, h);
}

/* the site search: each episode page's keywords */
{ const f = ROOT + "public/assets/js/search-index.js"; let s = readFileSync(f, "utf8");
  s = s.replace(/(\{g:"[^"]*",t:"([^"]*)",m:"[^"]*",u:"market-history\/(\d{4})-[^"]*\/",k:")[^"]*"/g, (all, a, title, y) => {
    const key = Object.keys(EPISODES.sp500).find(k => k.startsWith(y)) ;
    const t = key && EPISODES.sp500[key]; if (!t) return all;
    n++; return `${a}${(title + " " + t).replace(/["\\]/g, "")}"`;
  });
  writeFileSync(f, s); }
console.log("changes:", n);
