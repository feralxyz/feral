// calendar/index.html: five weeks from the current one (New York time), taken from the week pages
// (calendar/week/<monday>/), which collector/calendar/build.ts refreshes daily. When the week pages
// run out, the index shows the weeks that are left.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PageBuilder } from "../pages";
import { DAY, iso, T } from "../crypto/format";

const ROOT = join(import.meta.dir, "..", "..", "calendar");
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dm = (d: string) => { const t = new Date(T(d)); return [t.getUTCDate(), MON[t.getUTCMonth()]] as const; };

/** "30 Nov to 6 Dec", "7 to 13 Dec". */
function span(mon: string) {
  const [a, am] = dm(mon), [b, bm] = dm(iso(T(mon) + 6 * DAY));
  return am === bm ? `${a} to ${b} ${bm}` : `${a} ${am} to ${b} ${bm}`;
}

function nyToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}

export const calendarIndex: PageBuilder = {
  key: "calendar",
  everyMs: 3600_000,
  async build() {
    const t = Date.now();
    const today = process.env.CAL_TODAY ?? nyToday(); // CAL_TODAY=2026-12-09 to try another week
    const monday = iso(T(today) - ((new Date(T(today)).getUTCDay() + 6) % 7) * DAY);
    const weeks: { mon: string; body: string }[] = [];
    let stamp = "";
    for (let k = 0; k < 5; k++) {
      const mon = iso(T(monday) + 7 * k * DAY), f = join(ROOT, "week", mon, "index.html");
      if (!existsSync(f)) continue;
      const h = readFileSync(f, "utf8");
      const body = h.match(/<table class="cl__table"[^>]*><thead>[\s\S]*?<\/thead>([\s\S]*?)<\/table>/)?.[1];
      if (body) weeks.push({ mon, body });
      stamp ||= h.match(/<p class="note__meta">(Official schedules\. Updated [^<]*)<\/p>/)?.[1] ?? "";
    }
    if (!weeks.length) throw new Error(`no week pages from ${monday}`);
    const chips = weeks
      .map(({ mon }, i) => {
        const k = (T(mon) - T(monday)) / (7 * DAY);
        const label = k === 0 ? `This week, ${span(mon)}` : k === 1 ? `Next week, ${span(mon)}` : span(mon);
        return `<button type="button" class="chip" data-week="${mon}" aria-pressed="${i === 0}">${label}</button>`;
      })
      .join("");
    return {
      t,
      parts: [
        ...(stamp ? [{ from: '<p class="note__meta">Official schedules.', to: "</p>", html: `<p class="note__meta">${stamp}</p>` }] : []),
        { from: '<div class="filters cl__weeks" role="group" aria-label="Week">', to: "</div>", html: `<div class="filters cl__weeks" role="group" aria-label="Week">${chips}</div>` },
        { from: '<table class="cl__table" aria-label="Calendar"><thead>', to: "</table>", html: `<table class="cl__table" aria-label="Calendar"><thead>${readFileSync(join(ROOT, "index.html"), "utf8").match(/<table class="cl__table" aria-label="Calendar"><thead>([\s\S]*?<\/thead>)/)![1]}${weeks.map((w) => w.body).join("")}</table>` },
      ],
    };
  },
};
