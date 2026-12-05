// Putting fresh parts into a page: shared by the collector, the daily build, the dev server and
// the Cloudflare function (functions/_middleware.ts). No Node or Bun APIs here.
//
// A part replaces everything from the first `from` (inclusive) to the next `to` after it
// (inclusive). Its html must contain both markers again, so the next patch still finds them.

export interface Part {
  from: string;
  to: string;
  html: string;
}

export interface PageParts {
  t: number; // when the data was fetched, ms
  parts: Part[];
}

const META = /<meta name="feral-data" content="(\d+)">/;

/** When the page's figures were fetched, if it says. */
export const builtAt = (html: string) => Number(html.match(META)?.[1] ?? 0);

/**
 * The page with the parts put in. Parts whose markers are missing are skipped; figures older
 * than the page's own are not put in at all.
 */
export function applyParts(html: string, p: PageParts): string {
  if (builtAt(html) >= p.t) return html;
  let out = html;
  for (const part of p.parts) {
    // The first `from` with no other `from` between it and its `to`: markers may repeat.
    let a = out.indexOf(part.from), b = -1;
    while (a >= 0) {
      b = out.indexOf(part.to, a + part.from.length);
      const next = out.indexOf(part.from, a + 1);
      if (b < 0 || next < 0 || b < next) break;
      a = next;
    }
    if (a < 0 || b < 0) continue;
    out = out.slice(0, a) + part.html + out.slice(b + part.to.length);
  }
  const meta = `<meta name="feral-data" content="${p.t}">`;
  return META.test(out) ? out.replace(META, meta) : out.replace("</head>", `${meta}\n</head>`);
}

/** "/crypto/prices/" and "/crypto/prices/index.html" both as "crypto/prices". */
export function pageKey(pathname: string): string {
  return pathname.replace(/^\/+/, "").replace(/(^|\/)index\.html$/, "").replace(/\/+$/, "");
}
