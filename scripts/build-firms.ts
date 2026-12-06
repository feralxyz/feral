// Builds /firms/ from the Recruiting calendar (recruiting-calendar/index.html) and the profiles in
// firm-profiles.ts. Run after the calendar changes:  bun scripts/build-firms.ts
import { readFileSync, writeFileSync } from "fs";
import { PROFILES } from "./firm-profiles.ts";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const cal = readFileSync(ROOT + "recruiting-calendar/index.html", "utf8");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const un = (s: string) => s.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').trim();
const attr = (s: string, a: string) => (s.match(new RegExp(`${a}="([^"]*)"`)) || [])[1] || "";
const MON: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const iso = (s: string) => { const m = s.match(/^(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})/); return m ? `${m[3]}-${String(MON[m[2]] + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}` : ""; };
const today = new Date().toISOString().slice(0, 10);

type P = { firm: string; name: string; where: string; cycle: string; opens: string; closes: string; href: string; group: string; div: string[]; check: boolean; kind: string };
const rows: P[] = [];
for (const m of cal.matchAll(/<tr class="rc-row"([^>]*)>([\s\S]*?)<\/tr>/g)) {
  const [, a, body] = m;
  const firm = un((body.match(/<span class="cl__ev">([\s\S]*?)<\/span>/) || [])[1] || "");
  const sub = un((body.match(/<span class="rc-sub">([\s\S]*?)<\/span>/) || [])[1] || "");
  const cut = sub.lastIndexOf(". ");
  const td = (l: string) => un((body.match(new RegExp(`data-label="${l}">([\\s\\S]*?)</td>`)) || [])[1] || "");
  if (!firm) continue;
  rows.push({
    firm, name: cut > 0 ? sub.slice(0, cut) : sub, where: cut > 0 ? sub.slice(cut + 2) : "",
    cycle: td("Cycle"), opens: td("Opens"), closes: td("Closes"), href: attr(body, "href"),
    group: attr(a, "data-group"), div: attr(a, "data-div").replace(/&amp;/g, "&").split(" ").filter(d => d && d !== "Other"),
    check: /Not yet re-checked|Low confidence/.test(body), kind: attr(a, "data-kind"),
  });
}
if (rows.length < 20) throw new Error("only " + rows.length + " programmes read from the calendar");

function status(p: P): [string, string] {
  const c = iso(p.closes), o = iso(p.opens);
  if (/\(closed\)/.test(p.closes) || (c && c < today)) return ["closed", "Closed"];
  if (/Rolling/.test(p.opens + p.closes)) return ["open", "Rolling"];
  if (o && o > today) return ["soon", "Opens " + p.opens];
  if (c) return ["open", "Open"];
  if (/^Expected/.test(p.opens + p.closes)) return ["expected", "Expected"];
  return ["na", "Not announced"];
}
const GROUPS: [string, string, string][] = [
  ["bank", "banks", "Banks"], ["boutique", "boutiques", "Boutiques"], ["am", "asset-managers", "Asset managers"],
  ["hf", "hedge-funds", "Hedge funds"], ["quant", "trading-and-quant", "Trading and quant firms"],
];
const RANK: Record<string, number> = { open: 0, soon: 1, expected: 2, na: 3, closed: 4 };
const slug = (s: string) => s.toLowerCase().replace(/&/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const firms = new Map<string, P[]>();
for (const r of rows) firms.set(r.firm, [...(firms.get(r.firm) || []), r]);
const missing = [...firms.keys()].filter(f => !PROFILES[f]);
if (missing.length) console.warn("No profile yet for:", missing.join(", "));

let open = 0;
const prog = (p: P) => {
  const [st, label] = status(p); if (st === "open") open++;
  const when = [p.opens && p.opens !== "Not announced" ? "Opens " + p.opens.replace(/ \(.*\)$/, "") : "", p.closes && p.closes !== "Not announced" ? "Closes " + p.closes.replace(/ \(closed\)$/, "") : ""].filter(Boolean).join(" · ");
  return `<li class="fx-p" data-st="${st}" data-div="${esc(p.div.join(" "))}"${iso(p.closes) ? ` data-close="${iso(p.closes)}"` : ""}>` +
    `<div class="fx-p__main"><p class="fx-p__n">${esc(p.name)}</p><p class="fx-p__m">${esc([p.cycle, p.where].filter(Boolean).join(" · "))}${p.check && st !== "closed" ? ' · <span class="fx-chk">check the date on the firm\'s site</span>' : ""}</p></div>` +
    `<p class="fx-p__st"><span class="fx-st fx-st--${st}">${esc(label)}</span>${when ? `<span>${esc(when)}</span>` : ""}</p>` +
    (p.href ? `<a class="fx-go" href="${esc(p.href)}" rel="noopener">Apply<span class="visually-hidden">: ${esc(p.firm)}, ${esc(p.name)}</span> ↗</a>` : "") + "</li>";
};
const sections = GROUPS.map(([g, id, title]) => {
  const list = [...firms.entries()].filter(([, ps]) => ps[0].group === g).sort((a, b) => a[0].localeCompare(b[0]));
  if (!list.length) return "";
  const cards = list.map(([name, ps]) => {
    const pr = PROFILES[name], divs = [...new Set(ps.flatMap(p => p.div))];
    return `<article class="fm-firm fx-firm" id="f-${slug(name)}" data-group="${g}" aria-labelledby="f-${slug(name)}-h">` +
      `<header class="fx-firm__head"><h3 id="f-${slug(name)}-h">${esc(name)}</h3>${pr?.hq ? `<p class="fx-hq">${esc(pr.hq)}</p>` : ""}</header>` +
      (pr ? `<p class="fx-line">${esc(pr.line)}</p>` : "") +
      (divs.length ? `<p class="fx-divs"><span class="visually-hidden">Hires for: </span>${divs.map(d => `<span>${esc(d)}</span>`).join("")}</p>` : "") +
      `<ul class="fx-progs" aria-label="${esc(name)} programmes">${ps.slice().sort((x, y) => RANK[status(x)[0]] - RANK[status(y)[0]]).map(prog).join("")}</ul></article>`;
  }).join("");
  return `<section class="fx-group" id="${id}" aria-labelledby="${id}-h"><h2 id="${id}-h">${title} <span>${list.length}</span></h2><div class="fx-grid">${cards}</div></section>`;
}).join("\n      ");
const toc = GROUPS.filter(([g]) => rows.some(r => r.group === g)).map(([, id, title], i) => `<li><a href="#${id}"><b>${String(i + 1).padStart(2, "0")}</b>${title.replace(" firms", "")}</a></li>`).join("");
const divs = ["IB", "S&T", "AM", "ER", "Quant", "Risk"].filter(d => rows.some(r => r.div.includes(d)));

const main = `<main id="main" class="page gd fx">
  <div class="wrap">
    <header class="page__head gd-head">
      <p class="gd-kick"><a href="../careers/">Careers</a> · Firms</p>
      <h1 class="page__title">Firms</h1>
      <p class="lede">Who's hiring students, what each firm does, and where its programmes stand. Every programme comes from the <a href="../recruiting-calendar/">Recruiting calendar</a>, with a link straight to the firm's own page.</p>
      <ul class="tc-meta"><li>${firms.size} firms</li><li>${rows.length} programmes</li><li>${open} open now</li></ul>
    </header>
    <nav class="gd-toc" aria-label="Kinds of firm"><ol>${toc}</ol></nav>
    <div class="fx-ctl" hidden>
      <label class="fx-search"><span class="visually-hidden">Search firms and programmes</span><input type="search" placeholder="Search a firm or programme" autocomplete="off"></label>
      <div class="tc-deck__f" role="group" aria-label="Division"><button type="button" data-div="" aria-pressed="true">All</button>${divs.map(d => `<button type="button" data-div="${esc(d)}" aria-pressed="false">${esc(d)}</button>`).join("")}</div>
      <label class="fx-open"><input type="checkbox"> Open now</label>
      <p class="fx-count" aria-live="polite"></p>
    </div>
    <div class="fx-body">
      ${sections}
      <p class="fx-none" hidden>Nothing matches. Try another division or clear the search.</p>
      <section class="gd-sec" id="fm-how" aria-labelledby="fm-how-h"><h2 id="fm-how-h">Where this comes from</h2>
        <p class="gd-lede">The firms and programmes are the ones in Feral's Recruiting calendar, grouped here by firm. Dates come from each firm's careers site or the job posting. Where a firm hasn't posted yet, an expected window is based on when the same programme opened last year.</p>
        <p class="gd-lede">Programmes marked “check the date” haven't been confirmed again since they were first recorded. Always check the firm's own page before you plan around a date. The short descriptions are Feral's own summaries, not the firms'.</p></section>
    </div>
  </div>
</main>`;

const f = ROOT + "firms/index.html";
let h = readFileSync(f, "utf8");
const a = h.indexOf("<main"), b = h.indexOf("</main>") + 7;
h = h.slice(0, a) + main + h.slice(b);
const desc = "Banks, boutiques, asset managers, hedge funds and trading firms hiring students: what each one does, the divisions it hires for, and where its internship and graduate programmes stand.";
h = h.replace(/(<meta name="description" content=")[^"]*"/, `$1${esc(desc)}"`).replace(/(<meta property="og:description" content=")[^"]*"/, `$1${esc(desc)}"`)
  .replace(/<script src="\/assets\/js\/firms\.js"[^>]*><\/script>/, '<script src="/assets/js/firm-list.js" defer></script><script src="/assets/js/guide.js" defer></script>');
if (!h.includes("/assets/css/firm-list.css")) h = h.replace('<link rel="stylesheet" href="/assets/css/redesign.css">', '<link rel="stylesheet" href="/assets/css/redesign.css"><link rel="stylesheet" href="/assets/css/guide.css"><link rel="stylesheet" href="/assets/css/tech.css"><link rel="stylesheet" href="/assets/css/firm-list.css">');
if (!h.includes("firm-list.js") || !h.includes("firm-list.css")) throw new Error("wiring failed");
writeFileSync(f, h);
console.log(`${firms.size} firms, ${rows.length} programmes, ${open} open`);
