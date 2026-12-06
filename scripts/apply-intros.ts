// Puts the text of scripts/intros.ts into the pages. Run: bun scripts/apply-intros.ts [--dry]
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { INTROS } from "./intros.ts";

const ROOT = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const dry = process.argv.includes("--dry");
const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const EL = /<(p|h1|h2|h3|li|figcaption)(\s[^>]*)?>((?:(?!<\1[\s>])[\s\S])*?)<\/\1>/g;

const files = new Map<string, string>();
const get = (f: string) => files.get(f) ?? readFileSync(ROOT + f, "utf8");
let missing = 0, total = 0;

// "dir/*/index.html": every folder of dir.
const expand = (f: string) => {
  const i = f.indexOf("/*/");
  if (i < 0) return [f];
  const dir = f.slice(0, i);
  return readdirSync(ROOT + dir).filter((d) => existsSync(`${ROOT}${dir}/${d}${f.slice(i + 2)}`)).map((d) => `${dir}/${d}${f.slice(i + 2)}`);
};

for (const e of INTROS) {
  for (const f of e.f.flatMap(expand)) {
    const h = get(f);
    let n = 0;
    const out = h.replace(EL, (all, tag, attrs = "", inner) => {
      const t = strip(inner);
      if (!t.startsWith(e.p) || t === strip(e.n)) return all;
      // Only simple text (a leading <b>, inline links) is replaced; anything else is reported.
      if (/<(div|ul|ol|p|span class="[^"]*num)/.test(inner)) { console.log(`skip (nested) ${f}: ${e.p}`); return all; }
      n++;
      return `<${tag}${attrs}>${e.n}</${tag}>`;
    });
    const already = [...h.matchAll(EL)].some((m) => strip(m[3]) === strip(e.n));
    if (!n && !already) { console.log(`MISSING ${f}: ${e.p}`); missing++; }
    total += n;
    files.set(f, out);
  }
}
if (!dry) for (const [f, h] of files) writeFileSync(ROOT + f, h);
console.log(`replaced ${total}, missing ${missing}${dry ? " (dry run)" : ""}`);

// Descriptions
import { META } from "./intros.ts";
let metas = 0;
for (const [f, d] of Object.entries(META)) {
  let h = readFileSync(ROOT + f, "utf8");
  const v = d.replace(/&(?!amp;)/g, "&amp;").replace(/"/g, "&quot;");
  for (const attr of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
    h = h.replace(new RegExp(`(<meta ${attr} content=")[^"]*"`), (_, a) => { metas++; return `${a}${v}"`; });
  }
  if (!dry) writeFileSync(ROOT + f, h);
}
console.log(`descriptions ${metas}`);
