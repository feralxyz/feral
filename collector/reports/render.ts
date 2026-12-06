// The close note's page: reports/<date>/index.html, built on the newest note's page as a template
// (head, header and footer kept; the metadata and <main> replaced), plus the archive, the previous
// note's pager and the site search entry.

import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Chart, Note } from "./compose";
import { abs2, lvl, sgn2 } from "./compose";
import type { Pack } from "./facts";

const ROOT = join(import.meta.dir, "..", "..");
const REP = join(ROOT, "reports");
const SITE = "https://feralmarkets.com";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
const r1 = (v: number) => v.toFixed(1);
const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const short = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const mondayOf = (d: string) => iso(Date.parse(d) - ((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7) * DAY);

/** Horizontal bars around a zero line at x=186, as on the copied notes. */
export function bars(c: Chart) {
  const n = c.rows.length, h = 19 * n + 4;
  const maxUp = Math.max(0, ...c.rows.map((r) => r.chg)), maxDn = Math.max(0, ...c.rows.map((r) => -r.chg));
  const k = Math.min(maxUp ? 56.4 / maxUp : Infinity, maxDn ? 64 / maxDn : Infinity);
  const g = c.rows.map((r, i) => {
    const w = Math.max(1, Math.abs(r.chg) * k), up = r.chg >= 0, y = 15 + 19 * i;
    const v = `${sgn2(r.chg)}%`;
    const t = `${esc(r.label)}: ${v}${r.close != null ? `, close ${lvl(r.close, r.dp ?? 2)}` : ""}`;
    return `<g><title>${t}</title><text class="chart__label" x="0" y="${y}">${esc(r.label)}</text><rect class="${up ? "up" : "down"}" x="${(up ? 186 : 186 - w).toFixed(1)}" y="${(y - 8.5).toFixed(1)}" width="${r1(w)}" height="10"/><text class="chart__value mv--${up ? "up" : "down"}" x="300" y="${y}" text-anchor="end">${v}</text></g>`;
  });
  const aria = `${c.title}, change at the close: ${c.rows.map((r) => `${r.label} ${sgn2(r.chg)}%`).join(", ")}`;
  return `<figure class="report__margin"><h3>${esc(c.title)}</h3><svg class="chart" viewBox="0 0 300 ${h}" role="img" aria-label="${esc(aria)}"><line class="ref" x1="186" x2="186" y1="0" y2="${h}"/>${g.join("")}</svg><figcaption class="report__src">${esc(c.caption)}</figcaption></figure>`;
}

/** The Treasury curve on a square-root maturity axis, today solid and the session before dashed. */
function curveSvg(p: Pack) {
  const pts = p.curve;
  const x = (y: number) => 40 + 252 * Math.sqrt(y / 30);
  const vals = pts.flatMap((c) => [c.v, c.v - (c.chg ?? 0) / 100]);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.12 || 0.1;
  const y = (v: number) => 10 + (hi + pad - v) / (hi - lo + 2 * pad) * 100;
  const path = (f: (c: (typeof pts)[0]) => number) => pts.map((c, i) => `${i ? "L" : "M"}${r1(x(c.y))} ${r1(y(f(c)))}`).join(" ");
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line class="grid-line" x1="40" x2="292" y1="${r1(y(v))}" y2="${r1(y(v))}"/><text class="chart__label" x="0" y="${r1(y(v) + 4)}">${v.toFixed(2)}%</text>`).join("");
  const ticks = [["3M", 0.25], ["1Y", 1], ["2Y", 2], ["5Y", 5], ["10Y", 10], ["30Y", 30]].map(([l, m]) => `<text class="chart__label" x="${r1(x(m as number))}" y="125" text-anchor="middle">${l}</text>`).join("");
  const dots = pts.map((c) => `<circle class="dot" cx="${r1(x(c.y))}" cy="${r1(y(c.v))}" r="2.5"><title>${c.n}: ${c.v.toFixed(2)}%, ${c.chg != null ? `${c.chg < 0 ? "−" : c.chg > 0 ? "+" : ""}${Math.abs(c.chg)}bp` : "n/a"}</title></circle>`).join("");
  const aria = `US Treasury yield curve at the close of ${short(p.date)}, against ${short(p.curvePrev)}: ${pts.map((c) => `${c.n} ${c.v.toFixed(2)}%`).join(", ")}`;
  return `<figure class="report__margin"><h3>Treasury yield curve</h3><svg class="chart" viewBox="0 0 300 128" role="img" aria-label="${esc(aria)}">${grid}${ticks}<path class="dash" d="${path((c) => c.v - (c.chg ?? 0) / 100)}"/><path class="line" d="${path((c) => c.v)}"/>${dots}</svg><p class="key"><span><i class="k-solid"></i>${short(p.date).replace(/ \d{4}$/, "")}</span><span><i class="k-dash"></i>${short(p.curvePrev).replace(/ \d{4}$/, "")}</span></p><figcaption class="report__src">${p.curveFrom === "FRED" ? "FRED" : "Yahoo Finance (Treasury yield indices)"}, close of ${short(p.date)}.</figcaption></figure>`;
}

/** The next session's scheduled events from the calendar's week pages (high importance first). */
export function upcoming(date: string): string[] {
  let d = Date.parse(date) + DAY;
  while ([0, 6].includes(new Date(d).getUTCDay())) d += DAY;
  const next = iso(d), f = join(ROOT, "calendar", "week", mondayOf(next), "index.html");
  if (!existsSync(f)) return [];
  const g = readFileSync(f, "utf8").match(new RegExp(`<tbody class="cl__day-group" id="d-${next}"[\\s\\S]*?</tbody>`))?.[0];
  if (!g) return [];
  const day = new Date(next + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
  const rows = [...g.matchAll(/<tr class="cl__row"[^>]*data-imp="(\w+)"[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => {
    const time = strip(m[2].match(/<td class="cl__ny"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? "");
    let ev = strip(m[2].match(/<span class="cl__ev">([\s\S]*?)<\/span>/)?.[1] ?? "");
    const er = ev.match(/^(.*?)(?:,? (?:Inc|Corp|Corporation|Co|Ltd|plc|N\.V|S\.A|AG|SE)\.?)*, ([A-Z.\-]+)$/);
    if (/data-type="earnings"/.test(m[0]) && er) ev = `${er[1]} (${er[2]}) earnings`;
    const region = strip(m[2].match(/<td class="cl__region">([\s\S]*?)<\/td>/)?.[1] ?? "");
    const prior = strip(m[2].match(/<td class="cl__prior"[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? "");
    const label = m[2].match(/<td class="cl__prior" data-label="(\w+)"/)?.[1] ?? "Previous";
    return { imp: m[1], text: `${day}, ${time.replace(/ (am|pm)$/, "$1").replace(/^(Before open|After close)$/, (s) => s.toLowerCase().replace("after close", "after the close").replace("before open", "before the open"))}: ${!region || /data-type="earnings"/.test(m[0]) ? "" : `${region} `}${ev}${prior ? `, ${label === "Estimate" ? "consensus" : "prior"} ${prior.replace(/^Est\. /, "")}` : ""}.` };
  });
  const order = ["High", "Medium", "Low"];
  return rows.sort((a, b) => order.indexOf(a.imp) - order.indexOf(b.imp)).slice(0, 3).map((r) => r.text);
}

function mainHtml(p: Pack, n: Note & { dateLong: string; dShort: string }, edition: number, words: number, prev: string | null) {
  const kpi = n.kpi.map((k) => `<li class="kpi__item"><span class="kpi__name">${esc(k.name)}</span><span class="kpi__level">${k.level}</span><span class="kpi__chg">${k.dir ? `<span class="mv mv--${k.dir}">${k.chg}</span>` : esc(k.chg)}</span></li>`).join("");
  const sec = (id: string, h: string, body: string) => `<section aria-labelledby="s-${id}"><h2 id="s-${id}">${h}</h2>${body}</section>`;
  const ps = (a: string[]) => a.map((x) => `<p>${esc(x)}</p>`).join("");
  const ol = (a: string[]) => `<ol class="ruled">${a.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>`;
  const body = [
    sec("takeaways", "Takeaways", ol(n.takeaways)),
    bars(n.moves),
    n.desk.length ? sec("desk-view", "Desk view", ps(n.desk)) : "",
    n.movers.rows.length ? bars(n.movers) : "",
    n.watch.length ? sec("watching", "What we watch", ol(n.watch)) : "",
    ...n.sections.filter((s) => s.paras.length).map((s) => sec(s.id, esc(s.h), ps(s.paras)) + (s.curve ? curveSvg(p) : s.chart ? bars(s.chart) : "")),
    sec("sources", "Sources", `<p>Levels at the close from Yahoo Finance${p.curveFrom === "FRED" ? "; the Treasury curve, breakevens and real yields from FRED" : "; Treasury yields from Yahoo Finance's yield indices (FRED publishes the full curve a day later)"}. The text is written from those figures by fixed rules, with no language model: every number in it is in the session's fact pack. The <a href="../../methodology/">methodology</a> explains how.</p><p>For information only. Not investment advice.</p>`),
  ].join("");
  const link = (href: string, t: string) => `<a class="link" href="${href}">${t} <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>`;
  const pager = [prev && link(`../${prev}/`, `Previous note, ${short(prev)}`), link(`../../calendar/week/${mondayOf(p.date)}/#d-${p.date}`, "The calendar for this session"), link("../", "All notes"), link("../../research/", "Research Library")].filter(Boolean).join("");
  return `<main id="main" class="page report">
  <div class="wrap">
    <article class="report__grid">
      <header class="page__head">
        <h1 class="page__title report__title">${esc(n.title)}</h1>
        <p class="lede">${esc(n.lede)}</p>
        <p class="note__meta"><time datetime="${p.date}">${n.dateLong}</time><span>Edition ${edition}</span><span>${Math.max(1, Math.round(words / 230))} min read</span></p>
        <div class="report__share" hidden>
          <button class="btn" type="button" data-share><span class="swap"><span class="swap__a"><svg class="icon" aria-hidden="true"><use href="#i-link"/></svg>Share this note</span><span class="swap__b" aria-hidden="true"><svg class="icon" aria-hidden="true"><use href="#i-check"/></svg>Link copied</span></span></button>
          <p class="report__share-status" role="status" aria-live="polite"></p>
        </div>
      </header>
      <aside class="report__side" aria-labelledby="side-title"><h2 class="report__side-title" id="side-title">The session in numbers</h2><ul class="kpi">${kpi}</ul><p class="report__src">Close and daily change, ${n.dShort}. Yahoo Finance${p.curveFrom === "FRED" ? ", FRED" : ""}; risk score and breadth by Feral.</p></aside>
      <div class="page__body">
      ${body}
      </div>
    </article>
    <nav class="report__pager" aria-label="More close notes">${pager}</nav>
  </div>
</main>`;
}

export const noteDates = () => readdirSync(REP).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && existsSync(join(REP, d, "index.html"))).sort();

/** Writes the note and updates the archive, the previous note's pager and the search index. */
export function writeNote(p: Pack, n: Note & { dateLong: string; dShort: string }) {
  const dates = noteDates().filter((d) => d !== p.date);
  const older = dates.filter((d) => d < p.date);
  const prev = older[older.length - 1] ?? null;
  const tplDate = dates[dates.length - 1];
  const tpl = readFileSync(join(REP, tplDate, "index.html"), "utf8");
  const edition = older.length + 1 + 2; // the copied archive starts at edition 3 (70 on 4 Dec with 68 notes)
  const text = [n.lede, ...n.takeaways, ...n.desk, ...n.watch, ...n.sections.flatMap((s) => s.paras)].join(" ");
  const words = text.split(/\s+/).length;
  const made = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  const full = `${n.title}: Feral close note, ${n.dShort}`;
  let html = tpl.slice(0, tpl.indexOf("<main")) + mainHtml(p, n, edition, words, prev) + tpl.slice(tpl.indexOf("</main>") + 7);
  const set = (re: RegExp, v: string) => { html = html.replace(re, () => v); };
  set(/<title>[\s\S]*?<\/title>/, `<title>${esc(full)}</title>`);
  set(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(n.lede)}">`);
  set(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${SITE}/reports/${p.date}/">`);
  set(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${SITE}/reports/${p.date}/">`);
  set(/<meta property="article:published_time" content="[^"]*">/, `<meta property="article:published_time" content="${made}">`);
  set(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(full)}">`);
  set(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(n.lede)}">`);
  set(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${SITE}/og-image.png">`);
  set(/<meta property="og:image:alt" content="[^"]*">/, `<meta property="og:image:alt" content="${esc(`The Feral close note for ${n.dShort}: ${n.title}`)}">`);
  for (const k of ["twitter:title", "twitter:description", "twitter:image"]) {
    const v = k === "twitter:title" ? esc(full) : k === "twitter:description" ? esc(n.lede) : `${SITE}/og-image.png`;
    set(new RegExp(`<meta name="${k}" content="[^"]*">`), `<meta name="${k}" content="${v}">`);
  }
  set(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Article", headline: n.title, description: n.lede, datePublished: made, dateModified: made, inLanguage: "en", author: { "@type": "Organization", name: "Feral", url: SITE }, mainEntityOfPage: `${SITE}/reports/${p.date}/` }).replace(/</g, "\\u003c")}</script>`);
  mkdirSync(join(REP, p.date), { recursive: true });
  writeFileSync(join(REP, p.date, "index.html"), html);

  // the previous note gets a "Next note" link
  if (prev) {
    const f = join(REP, prev, "index.html");
    let h = readFileSync(f, "utf8");
    if (!h.includes(`href="../${p.date}/"`)) {
      const nextLink = `<a class="link" href="../${p.date}/">Next note, ${short(p.date)} <svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a>`;
      h = h.replace(/(<nav class="report__pager"[^>]*>(?:\s*<a class="link" href="\.\.\/\d{4}-\d{2}-\d{2}\/">Previous[\s\S]*?<\/a>)?)/, (m) => m + nextLink);
      writeFileSync(f, h);
    }
  }
  updateArchive(p, n);
  updateSearch(p, n);
}

function updateArchive(p: Pack, n: Note) {
  const f = join(REP, "index.html");
  let h = readFileSync(f, "utf8");
  const spx = p.f["^GSPC"];
  const d = new Date(p.date + "T12:00:00Z");
  const li = `<li><a href="${p.date}/" data-spx="${spx?.close.toFixed(2) ?? ""}" data-chg="${spx?.chg.toFixed(2) ?? ""}"><time datetime="${p.date}">${d.getUTCDate()} ${d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</time><span class="note-list__title">${esc(n.title)}</span><svg class="icon" aria-hidden="true"><use href="#i-arrow-right"/></svg></a></li>`;
  // drop an older entry for the same day (a rebuilt note)
  h = h.replace(new RegExp(`<li><a href="${p.date}/"[\\s\\S]*?</li>`), "");
  const ym = p.date.slice(0, 7);
  if (h.includes(`id="m-${ym}"`)) {
    h = h.replace(new RegExp(`(<h2 id="m-${ym}">[^<]*</h2><ol class="note-list">)`), (m) => m + li);
  } else {
    const month = d.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
    h = h.replace(/(<div class="archive" id="all-notes">)/, (m) => `${m}<section class="archive__month" aria-labelledby="m-${ym}"><h2 id="m-${ym}">${month}</h2><ol class="note-list">${li}</ol></section>`);
  }
  const count = (h.match(/<li><a href="\d{4}-\d{2}-\d{2}\/"/g) ?? []).length;
  h = h.replace(/(Every US trading day, after the close\. )\d+ notes\./, (_, a) => `${a}${count} notes.`);
  writeFileSync(f, h);
}

function updateSearch(p: Pack, n: Note) {
  const f = join(ROOT, "public", "assets", "js", "search-index.js");
  if (!existsSync(f)) return;
  let s = readFileSync(f, "utf8");
  const u = `reports/${p.date}/`;
  s = s.replace(new RegExp(`\\{g:"Close notes",t:"[^"]*",m:"[^"]*",u:"${u}",k:"[^"]*"\\},`), "");
  const d = new Date(p.date + "T12:00:00Z");
  const long = d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const sh = short(p.date), dm = sh.replace(/ \d{4}$/, "");
  const entry = `{g:"Close notes",t:${JSON.stringify(n.title)},m:"${sh}",u:"${u}",k:"${long} ${sh} ${dm}"},`;
  const at = s.indexOf('{g:"Close notes"');
  s = at >= 0 ? s.slice(0, at) + entry + s.slice(at) : s;
  writeFileSync(f, s);
}
