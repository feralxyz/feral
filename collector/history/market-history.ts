// market-history/: the two pages that move with the market. The 35 past episodes are fixed and left alone.
//   The current episode (since January 2024): every S&P 500 close, its fall from peak to low and the figures beside it.
//   The index: the long chart (its points before the stored end are kept; later weeks are added) and the last episode's row.

import type { PageBuilder } from "../pages";
import type { Part } from "../patch";
import { DAY, dayName, iso, MINUS, T } from "../crypto/format";
import { asJsonScript } from "../crypto/live";
import { yahooDaily } from "../yahoo";

const EP_FROM = "2024-01-01";
const DEEPEST = 86.2; // the Great Depression, the scale of the timeline's bars
const commas = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (v: number) => `${v < 0 ? MINUS : "+"}${Math.abs(v).toFixed(1)}%`;
const mv = (v: number) => `<span class="mv mv--${v < 0 ? "down" : "up"}">${pct(v)}</span>`;
const noYear = (d: string) => dayName(d).replace(/ \d{4}$/, "");
const span = (a: string, b: string) => (a.slice(0, 4) === b.slice(0, 4) ? `${noYear(a)} to ${dayName(b)}` : `${dayName(a)} to ${dayName(b)}`);
const months = (a: string, b: string) => {
  const n = Math.max(1, Math.round((T(b) - T(a)) / DAY / (365.25 / 12)));
  return `${n} month${n === 1 ? "" : "s"}`;
};
const kpi = (name: string, level: string, chg: string) => `<li class="kpi__item"><span class="kpi__name">${name}</span><span class="kpi__level">${level}</span><span class="kpi__chg">${chg}</span></li>`;

/** The largest fall from a close to a later close: the indices of the peak, the low and the first close back at the peak. */
function fall(d: [string, number][]) {
  let hi = 0, peak = 0, low = 0, worst = 0;
  d.forEach(([, v], i) => {
    if (v > d[hi][1]) hi = i;
    const f = v / d[hi][1] - 1;
    if (f < worst) [worst, peak, low] = [f, hi, i];
  });
  const back = d.findIndex(([, v], i) => i > low && v >= d[peak][1]);
  return { peak, low, back, pct: worst * 100 };
}

async function closes() {
  const s = await yahooDaily("^GSPC", Math.floor(T("2023-12-01") / 1000));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  return [...s].filter(([d]) => d < today).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => [d, Math.round(v * 100) / 100] as [string, number]);
}

export const episodePage: PageBuilder = {
  key: "market-history/2024-ai-boom-and-the-tariff-shock",
  everyMs: 6 * 3600_000,
  async build() {
    const t = Date.now();
    const all = await closes();
    const before = all.filter(([d]) => d < EP_FROM).at(-1)!;
    const d = all.filter(([x]) => x >= EP_FROM);
    const f = fall(d);
    const [first, last] = [d[0], d.at(-1)!];
    const [p, l] = [d[f.peak], d[f.low]];
    const b = f.back >= 0 ? d[f.back] : null;
    const data = { kind: "episode", log: false, d, peak: f.peak, low: f.low, back: f.back >= 0 ? f.back : null, ep: [first[0], last[0]] };
    const over = (last[1] / before[1] - 1) * 100;
    const aria = `S&amp;P 500 daily close from ${dayName(first[0])} to ${dayName(last[0])}: peak ${commas(p[1])} on ${dayName(p[0])}, low ${commas(l[1])} on ${dayName(l[0])}, ${pct(f.pct)}, ${b ? `back at the peak on ${dayName(b[0])}` : "not yet back at the peak"}.`;
    const aside = [
      kpi("Fall, peak to low", mv(f.pct), span(p[0], l[0])),
      kpi("To the low", months(p[0], l[0]), `${f.low - f.peak} sessions`),
      kpi("Peak", commas(p[1]), dayName(p[0])),
      kpi("Low", commas(l[1]), dayName(l[0])),
      kpi("Back at the peak", b ? months(l[0], b[0]) : "Not yet", b ? dayName(b[0]) : `as of ${dayName(last[0])}`),
      kpi("Over the episode", mv(over), span(before[0], last[0])),
    ].join("");
    const parts: Part[] = [
      { from: "<span>Episode 36 of 36</span><span>Fall ", to: "</p>", html: `<span>Episode 36 of 36</span><span>Fall ${mv(f.pct)}</span></p>` },
      { from: 'aria-label="S&amp;P 500 daily close from ', to: '">', html: `aria-label="${aria}">` },
      { from: '<script type="application/json" class="mh-data" id="mh-episode">', to: "</script>", html: `<script type="application/json" class="mh-data" id="mh-episode">${asJsonScript(data)}</script>` },
      {
        from: '</figure><p class="report__src">',
        to: "</aside>",
        html: `</figure><p class="report__src">S&amp;P 500 daily close, price only. Yahoo Finance, ^GSPC, to ${dayName(last[0])}.</p></section>
    <aside class="report__side dd__side" aria-labelledby="side-title"><h2 class="report__side-title" id="side-title">The fall in numbers</h2><ul class="kpi">${aside}</ul><p class="report__src">S&amp;P 500 daily close, price only. Yahoo Finance, ^GSPC. As of ${dayName(last[0])}. Over the episode: from the last close before it to its last close.</p></aside>`,
      },
    ];
    return { t, parts };
  },
};

/** The long chart's stored points, from the page as it was built. */
async function storedOverview(): Promise<{ d: [string, number][]; eps: unknown[][]; bands: [string, string][] }> {
  const h = await Bun.file("market-history/index.html").text();
  return JSON.parse(h.match(/id="mh-overview">([\s\S]*?)<\/script>/)![1]);
}

export const historyIndex: PageBuilder = {
  key: "market-history",
  everyMs: 6 * 3600_000,
  async build() {
    const t = Date.now();
    const all = await closes();
    const ov = await storedOverview();
    const ep = all.filter(([x]) => x >= EP_FROM);
    const f = fall(ep);
    const last = ep.at(-1)!;
    // Keep the stored points up to the start of the latest week they hold, then one close a week, and the last close.
    const keepTo = iso(T(ov.d.at(-1)![0]) - 7 * DAY);
    const d = ov.d.filter(([x]) => x <= keepTo);
    const weekOf = (x: string) => Math.floor((T(x) - T("1970-01-05")) / (7 * DAY));
    all.filter(([x]) => x > keepTo).forEach(([x, v], i, a) => {
      if (i === a.length - 1 || weekOf(a[i + 1][0]) !== weekOf(x)) d.push([x, v]);
    });
    const eps = ov.eps.slice();
    eps[eps.length - 1] = [...eps.at(-1)!.slice(0, 5), pct(f.pct)];
    const bands = ov.bands.slice();
    bands[bands.length - 1] = [ep[f.peak][0], ep[f.low][0]];
    const data = { ...ov, d, eps, bands };
    const deepest = Math.min(-DEEPEST, f.pct);
    return {
      t,
      parts: [
        { from: "<span>Yahoo Finance, to ", to: "</span>", html: `<span>Yahoo Finance, to ${dayName(last[0])}</span>` },
        { from: 'aria-label="The S&amp;P 500 daily close from 30 Dec 1927 to ', to: '">', html: `aria-label="The S&amp;P 500 daily close from 30 Dec 1927 to ${dayName(last[0])} on a log scale, with each episode's fall from peak to low shaded. Deepest: ${pct(deepest)}.">` },
        { from: '<script type="application/json" class="mh-data" id="mh-overview">', to: "</script>", html: `<script type="application/json" class="mh-data" id="mh-overview">${asJsonScript(data)}</script>` },
        { from: "Yahoo Finance, ^GSPC, to ", to: ".</p>", html: `Yahoo Finance, ^GSPC, to ${dayName(last[0])}.</p>` },
        {
          from: '<a href="2024-ai-boom-and-the-tariff-shock/">',
          to: "</a>",
          html: `<a href="2024-ai-boom-and-the-tariff-shock/"><span class="mh-tl__years">Since 2024</span><span class="mh-tl__name">The AI boom and the tariff shock</span><span class="mh-tl__bar" aria-hidden="true"><i style="width:${((-f.pct / -deepest) * 100).toFixed(1)}%"></i></span><span class="mh-tl__fall">${mv(f.pct)}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>`,
        },
      ],
    };
  },
};
