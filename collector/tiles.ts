// Puts tile figures into the Hedge Fund Data landing page HTML: the figure, caption and tooltip of
// each tile, and its sparkline in the #hf-landing JSON that landing.js draws.
// Pure text in, text out (no files), so it runs both in the collector on a PC and in the
// Cloudflare function that serves the page (functions/hedge-fund-data/index.ts).
// Tiles without data are left exactly as they are.

import type { Tile } from "./lib";

export type TileSet = Record<string, { tile: Tile; asof?: string; readAt?: string }>;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

export function applyTiles(html: string, tiles: TileSet): { html: string; done: string[] } {
  const tileRe = /<a class="ls__t" href="([\w-]+)\/"[^>]*>[\s\S]*?<\/a>/g;
  const order = [...html.matchAll(tileRe)].map((m) => m[1]);

  const jsonRe = /(<script type="application\/json" id="hf-landing">)([\s\S]*?)(<\/script>)/;
  const jm = html.match(jsonRe);
  if (!jm) throw new Error("hf-landing data block not found in the Hedge Fund Data page");
  const charts = JSON.parse(jm[2]) as unknown[];

  const done: string[] = [];
  for (const [name, s] of Object.entries(tiles)) {
    const i = order.indexOf(name);
    if (i < 0 || !s?.tile) continue;
    const t = s.tile;
    html = html.replace(tileRe, (whole, href: string) => {
      if (href !== name) return whole;
      return whole
        .replace(/title="[^"]*"/, `title="${esc(t.title)}"`)
        .replace(/<b>[\s\S]*?<\/b>/, `<b>${esc(t.value)}</b>`)
        .replace(/<span>[\s\S]*?<\/span>/, `<span>${esc(t.caption)}</span>`);
    });
    charts[i] = t.chart;
    done.push(name);
  }
  html = html.replace(jsonRe, (_m, a: string, _b: string, c: string) => a + JSON.stringify(charts) + c);
  return { html, done };
}
