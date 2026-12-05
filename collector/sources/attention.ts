// Readers' attention: daily views of English Wikipedia articles on companies and market subjects
// (Wikimedia pageviews API, people only). The tile shows the article read most above its normal:
// the latest day against the median of the 60 days before it.

import { contactHeaders, getJson, round, type Source } from "../lib";

const API = "https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user";

/** [Wikipedia article title, label shown on the tile] */
const ARTICLES: [string, string][] = [
  ["Apple_Inc.", "Apple"],
  ["Microsoft", "Microsoft"],
  ["Nvidia", "Nvidia"],
  ["Alphabet_Inc.", "Alphabet"],
  ["Amazon_(company)", "Amazon"],
  ["Meta_Platforms", "Meta"],
  ["Tesla,_Inc.", "Tesla"],
  ["Berkshire_Hathaway", "Berkshire Hathaway"],
  ["JPMorgan_Chase", "JPMorgan Chase"],
  ["Eli_Lilly_and_Company", "Eli Lilly"],
  ["Visa_Inc.", "Visa"],
  ["Broadcom", "Broadcom"],
  ["Walmart", "Walmart"],
  ["ExxonMobil", "ExxonMobil"],
  ["UnitedHealth_Group", "UnitedHealth"],
  ["Mastercard", "Mastercard"],
  ["Netflix", "Netflix"],
  ["Oracle_Corporation", "Oracle"],
  ["Costco", "Costco"],
  ["Johnson_&_Johnson", "Johnson & Johnson"],
  ["Procter_&_Gamble", "Procter & Gamble"],
  ["Home_Depot", "Home Depot"],
  ["Bank_of_America", "Bank of America"],
  ["AbbVie", "AbbVie"],
  ["The_Coca-Cola_Company", "Coca-Cola"],
  ["Chevron_Corporation", "Chevron"],
  ["AMD", "AMD"],
  ["Intel", "Intel"],
  ["Salesforce", "Salesforce"],
  ["Palantir_Technologies", "Palantir"],
  ["Goldman_Sachs", "Goldman Sachs"],
  ["Morgan_Stanley", "Morgan Stanley"],
  ["BlackRock", "BlackRock"],
  ["Boeing", "Boeing"],
  ["Pfizer", "Pfizer"],
  ["Novo_Nordisk", "Novo Nordisk"],
  ["TSMC", "TSMC"],
  ["ASML_Holding", "ASML"],
  ["Samsung_Electronics", "Samsung Electronics"],
  ["Toyota", "Toyota"],
  ["LVMH", "LVMH"],
  ["OpenAI", "OpenAI"],
  ["Bitcoin", "Bitcoin"],
  ["Ethereum", "Ethereum"],
  ["Gold_as_an_investment", "Gold"],
  ["Federal_Reserve", "Federal Reserve"],
  ["Inflation", "Inflation"],
  ["Recession", "Recession"],
  ["S&P_500", "S&P 500"],
  ["Nasdaq", "Nasdaq"],
  ["Dow_Jones_Industrial_Average", "Dow Jones"],
  ["Tariff", "Tariffs"],
];

/** Below this many readers a day, a jump is noise, not news. */
const MIN_NORMAL = 300;

interface Item {
  timestamp: string;
  views: number;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const attention: Source = {
  name: "attention",
  async collect() {
    const end = new Date(Date.now() - 864e5);
    const start = new Date(end.getTime() - 70 * 864e5);
    const rows: { label: string; title: string; dates: string[]; views: number[]; ratio: number; normal: number }[] = [];

    for (const [title, label] of ARTICLES) {
      try {
        const url = `${API}/${encodeURIComponent(title)}/daily/${ymd(start)}/${ymd(end)}`;
        // Wikimedia answers 429 to bursts: pause and try again before giving up on an article.
        const init = { headers: contactHeaders() };
        const r = await getJson<{ items: Item[] }>(url, init).catch(async (err) => {
          if (!String(err?.message).startsWith("429")) throw err;
          await Bun.sleep(15_000);
          return getJson<{ items: Item[] }>(url, init);
        });
        const items = r.items ?? [];
        if (items.length < 30) continue;
        const views = items.map((i) => i.views);
        const dates = items.map((i) => `${i.timestamp.slice(0, 4)}-${i.timestamp.slice(4, 6)}-${i.timestamp.slice(6, 8)}`);
        const latest = views[views.length - 1];
        const normal = median(views.slice(-61, -1));
        rows.push({ label, title, dates, views, normal, ratio: normal > 0 ? latest / normal : 0 });
      } catch (err) {
        console.warn(`  attention: skipped ${label}: ${(err as Error).message}`);
      }
      await Bun.sleep(400);
    }
    if (rows.length < ARTICLES.length / 2) throw new Error(`Wikimedia: only ${rows.length} of ${ARTICLES.length} articles read`);

    const ranked = rows.filter((r) => r.normal >= MIN_NORMAL).sort((a, b) => b.ratio - a.ratio);
    const pick = ranked[0] ?? rows[0];
    const asof = pick.dates[pick.dates.length - 1];
    const x = pick.ratio >= 10 ? Math.round(pick.ratio) : round(pick.ratio, 1);

    return {
      asof,
      tile: {
        value: `${x}×`,
        caption: `${pick.label}, against normal`,
        title: `${pick.label}: readers a day, 60 days`,
        chart: ["line", pick.views.slice(-60)],
      },
      detail: {
        note: "English Wikipedia, people only. Ratio = latest day / median of the 60 days before it",
        articles: ranked.concat(rows.filter((r) => r.normal < MIN_NORMAL)).map((r) => ({
          label: r.label,
          article: r.title,
          latest: r.views[r.views.length - 1],
          normal: r.normal,
          ratio: round(r.ratio, 2),
        })),
      },
    };
  },
};
