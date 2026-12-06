// Builds the 9 technicals pages from content/<slug>.ts. Run: bun build.ts
import { readFileSync, writeFileSync } from "fs";
const ROOT = "C:/Users/kaelia/Documents/website/feral/break-into-wall-street/technicals/";
const ORDER = ["accounting", "valuation", "lbo", "mergers-and-acquisitions", "markets", "rates-and-the-fed", "stock-pitch", "brainteasers-and-mental-maths", "behavioural-and-fit"];
type Row = [string, string, string, string?];
type Q = { l: "c" | "a"; q: string; a: string[]; f?: string };
type T = { title: string; short: string; desc: string; lede: string; ideas: [string, string][]; ex: { title: string; set: string; cols: [string, string, string]; rows: Row[]; note: string }; qs: Q[]; miss: string[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const T: Record<string, T> = {};
for (const s of ORDER) T[s] = (await import(`./content/${s}.ts`)).default;

for (const [n, slug] of ORDER.entries()) {
  const t = T[slug], prev = ORDER[n - 1], next = ORDER[n + 1];
  const core = t.qs.filter(q => q.l === "c").length, adv = t.qs.length - core;
  const toc = ORDER.map((s, i) => `<li><a href="../${s}/"${s === slug ? ' class="on" aria-current="page"' : ""}><b>${String(i + 1).padStart(2, "0")}</b>${esc(T[s].short)}</a></li>`).join("");
  let g = "";
  const rows = t.ex.rows.map(([grp, k, v, c]) => {
    const cls = [grp ? "tc-g" : "", c || ""].filter(Boolean).join(" ");
    return `<tr${cls ? ` class="${cls}"` : ""}><th scope="row">${esc(grp)}</th><td>${esc(k)}</td><td class="tc-v">${esc(v)}</td></tr>`;
  }).join("");
  const qs = t.qs.map(q => `<li data-level="${q.l === "c" ? "core" : "advanced"}"><p class="tc-q">${esc(q.q)}${q.l === "a" ? '<span class="tc-lv">Advanced</span>' : ""}</p><div class="tc-a">${q.a.map(p => `<p>${esc(p)}</p>`).join("")}${q.f ? `<p class="tc-follow"><b>They may follow with:</b> ${esc(q.f)}</p>` : ""}</div></li>`).join("");
  const main = `<main id="main" class="page gd tc" data-topic="${slug}">
  <div class="wrap">
    <header class="page__head gd-head">
      <p class="gd-kick"><a href="../../#pw-tech">Getting into finance</a> · Technicals ${n + 1} of 9</p>
      <h1 class="page__title">${esc(t.title)}</h1>
      <p class="lede">${esc(t.lede)}</p>
      <ul class="tc-meta"><li>${t.qs.length} questions: ${core} core, ${adv} advanced</li><li>Your progress stays in this browser</li><li>Reviewed 6 Dec 2026</li></ul>
    </header>
    <nav class="gd-toc" aria-label="Technicals topics"><ol>${toc}</ol></nav>
    <div class="gd-body">
      <section class="gd-sec" id="tc-ideas" aria-labelledby="tc-ideas-h"><p class="gd-n" aria-hidden="true">01</p><h2 id="tc-ideas-h">The ideas to have cold</h2>
        <ol class="tc-ideas">${t.ideas.map(([h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join("")}</ol></section>
      <section class="gd-sec" id="tc-example" aria-labelledby="tc-ex-h"><p class="gd-n" aria-hidden="true">02</p><h2 id="tc-ex-h">${esc(t.ex.title)}</h2>
        <p class="gd-lede">${esc(t.ex.set)}</p>
        <div class="tc-ex__ctl" hidden><button type="button" class="tc-b tc-b--show tc-ex__next">Start</button><button type="button" class="tc-b tc-ex__all">Show it all</button></div>
        <div class="tc-ex__wrap"><table class="tc-ex"><thead><tr>${t.ex.cols.map(c => `<th scope="col"${c === t.ex.cols[2] ? ' class="tc-v"' : ""}>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>
        <p class="tc-ex__note">${esc(t.ex.note)}</p></section>
      <section class="gd-sec" id="tc-practice" aria-labelledby="tc-pr-h"><p class="gd-n" aria-hidden="true">03</p><h2 id="tc-pr-h">Practice</h2>
        <p class="gd-lede">Answer out loud before you look. Mark each card: the ones you want to go over again come back first next time.</p>
        <div class="tc-deck" hidden>
          <div class="tc-deck__bar"><div class="tc-deck__f" role="group" aria-label="Which questions"><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="core" aria-pressed="false">Core</button><button type="button" data-f="advanced" aria-pressed="false">Advanced</button><button type="button" data-f="again" aria-pressed="false">Go over again</button></div><button type="button" class="tc-reset">Start over</button></div>
          <div class="tc-dots" aria-hidden="true"></div><p class="tc-prog" aria-live="polite"></p>
          <article class="tc-card" aria-live="polite"></article>
        </div>
        <button type="button" class="tc-seeall" hidden>See every question and answer</button>
        <ol class="tc-list">${qs}</ol></section>
      <section class="gd-sec" id="tc-miss" aria-labelledby="tc-mi-h"><p class="gd-n" aria-hidden="true">04</p><h2 id="tc-mi-h">Where people slip</h2>
        <ul class="tc-miss">${t.miss.map(m => `<li>${esc(m)}</li>`).join("")}</ul></section>
      <nav class="tc-pager" aria-label="More topics">${prev ? `<a href="../${prev}/"><span>Previous</span><b>${esc(T[prev].title)}</b></a>` : `<a href="../../"><span>Back to</span><b>Getting into finance</b></a>`}${next ? `<a href="../${next}/"><span>Next</span><b>${esc(T[next].title)}</b></a>` : `<a href="../../../interview-prep/"><span>Then</span><b>This week's markets in Interview Prep</b></a>`}</nav>
    </div>
  </div>
</main>`;
  const f = ROOT + slug + "/index.html";
  let h = readFileSync(f, "utf8");
  const a = h.indexOf("<main"), b = h.indexOf("</main>") + 7;
  if (a < 0 || b < 7) throw new Error("no main in " + slug);
  h = h.slice(0, a) + main + h.slice(b);
  const title = `${t.title}: interview preparation, Feral`, d = esc(t.desc);
  h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta property="og:title" content=")[^"]*"/, `$1${esc(title)}"`)
    .replace(/(<meta name="description" content=")[^"]*"/, `$1${d}"`)
    .replace(/(<meta property="og:description" content=")[^"]*"/, `$1${d}"`)
    .replace(/<script src="\/assets\/js\/technicals\.js"[^>]*><\/script>/, '<script src="/assets/js/tech.js" defer></script>');
  if (!h.includes("/assets/css/tech.css")) h = h.replace('<link rel="stylesheet" href="/assets/css/redesign.css">', '<link rel="stylesheet" href="/assets/css/redesign.css"><link rel="stylesheet" href="/assets/css/guide.css"><link rel="stylesheet" href="/assets/css/tech.css">');
  if (!h.includes("/assets/js/tech.js") || !h.includes("tech.css")) throw new Error("wiring failed in " + slug);
  writeFileSync(f, h);
  console.log(slug, t.qs.length, "questions");
}
