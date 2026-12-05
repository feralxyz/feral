// The parts of a coin page worked out from its daily closes: returns, months, biggest days,
// daily moves, the $1,000 table, the great falls, and the charts' data.
// p[i] is the close on start + i days; the last value is today's price so far.

import { DAY, T, dayName, esc, iso, MINUS, monthName, pctSpan, price, whole } from "./format";

export interface Series {
  start: string;
  p: (number | null)[];
}

const at = (s: Series, day: string) => {
  const i = Math.round((T(day) - T(s.start)) / DAY);
  return i >= 0 && i < s.p.length ? s.p[i] : null;
};
const lastDay = (s: Series) => iso(T(s.start) + (s.p.length - 1) * DAY);
const chg = (a: number | null, b: number | null) => (a != null && b != null && b > 0 ? (a / b - 1) * 100 : null);

/** Change from `days` ago to the last value. */
function back(s: Series, days: number) {
  const L = s.p.length - 1;
  return L - days >= 0 ? chg(s.p[L], s.p[L - days]) : null;
}

const PERIODS: [string, number][] = [["24 hours", 1], ["Week", 7], ["Month", 30], ["3 months", 91]];
const LONG: [string, number][] = [["Year", 365], ["3 years", 1095], ["5 years", 1826]];

export function returnsRows(coin: Series, btc: Series, name: string) {
  const end = lastDay(coin);
  const yearStart = `${Number(end.slice(0, 4)) - 1}-12-31`;
  const rows: [string, number | null, number | null][] = PERIODS.map(([l, d]) => [l, back(coin, d), back(btc, d)]);
  if (at(coin, yearStart) != null) rows.push(["This year", chg(coin.p.at(-1)!, at(coin, yearStart)), chg(btc.p.at(-1)!, at(btc, yearStart))]);
  for (const [l, d] of LONG) if (coin.p.length - 1 >= d) rows.push([l, back(coin, d), back(btc, d)]);
  rows.push([`Since ${monthName(coin.start)}`, chg(coin.p.at(-1)!, coin.p[0]), chg(btc.p.at(-1)!, at(btc, coin.start))]);
  return `<thead><tr><th scope="col">Period</th><th scope="col">${esc(name)}</th><th scope="col">Bitcoin</th></tr></thead><tbody>${rows
    .map(([l, a, b]) => `<tr><th scope="row">${l}</th><td>${pctSpan(a)}</td><td>${pctSpan(b)}</td></tr>`)
    .join("")}</tbody>`;
}

/** Month-end closes, { "2026-11": close }, plus each year's last close. */
function monthEnds(s: Series) {
  const out = new Map<string, number>();
  s.p.forEach((v, i) => {
    if (v != null) out.set(iso(T(s.start) + i * DAY).slice(0, 7), v);
  });
  return out;
}

const shade = (r: number) => `background:rgba(${r >= 0 ? "31,210,122" : "255,75,82"},${Math.min(0.62, 0.12 + 0.5 * Math.abs(r)).toFixed(3)})`;

export function monthsRows(s: Series) {
  const ends = monthEnds(s);
  const first = s.start.slice(0, 4), last = lastDay(s).slice(0, 4);
  const rows: string[] = [];
  for (let y = Number(last); y >= Number(first); y--) {
    const cells: string[] = [];
    for (let m = 1; m <= 12; m++) {
      const k = `${y}-${String(m).padStart(2, "0")}`;
      const prevK = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
      const a = ends.get(k), b = ends.get(prevK);
      if (a == null || b == null) {
        cells.push("<td></td>");
        continue;
      }
      const r = a / b - 1;
      const pct = Math.round(r * 100);
      cells.push(`<td style="${pct === 0 ? "background:transparent" : shade(r)}">${pct > 0 ? "+" : pct < 0 ? MINUS : ""}${Math.abs(pct)}%</td>`);
    }
    // The year compounds its months: from the previous December's close, or the first month-end.
    const yEnd = ends.get(`${y}-12`) ?? s.p.at(-1)!;
    const yStart = ends.get(`${y - 1}-12`) ?? ends.get(s.start.slice(0, 7))!;
    rows.push(`<tr><th scope="row">${y}</th>${cells.join("")}<td class="yr">${pctSpan((yEnd / yStart - 1) * 100)}</td></tr>`);
  }
  return `<tbody>${rows.join("")}</tbody>`;
}

/** Daily % moves with their dates (from the second close on). */
function moves(s: Series) {
  const out: { d: string; r: number }[] = [];
  for (let i = 1; i < s.p.length; i++) {
    const a = s.p[i], b = s.p[i - 1];
    if (a != null && b != null && b > 0) out.push({ d: iso(T(s.start) + i * DAY), r: (a / b - 1) * 100 });
  }
  return out;
}

export function biggestDays(s: Series) {
  const m = moves(s);
  const li = (x: { d: string; r: number }) => `<li><span>${dayName(x.d)}</span>${pctSpan(x.r)}</li>`;
  const up = [...m].sort((a, b) => b.r - a.r).slice(0, 5), down = [...m].sort((a, b) => a.r - b.r).slice(0, 5);
  return `<div class="cc-days"><div><h3>Rises</h3><ol>${up.map(li).join("")}</ol></div><div><h3>Falls</h3><ol>${down.map(li).join("")}</ol></div></div>`;
}

export function histogram(s: Series) {
  const bins = Array(31).fill(0);
  for (const { r } of moves(s)) bins[Math.max(0, Math.min(30, Math.floor(r) + 15))]++;
  return bins;
}

export function movesRead(s: Series, name: string) {
  const m = moves(s);
  // A rise is a move still above zero when rounded to 0.1%.
  const rose = Math.round((m.filter((x) => Math.round(x.r * 10) > 0).length / m.length) * 100);
  const big = m.filter((x) => Math.abs(x.r) >= 10).length;
  return `${esc(name)} rose on ${rose}% of days; ${big ? `one day in ${Math.round(m.length / big)} it moved 10% or more either way` : "it never moved 10% in a day"}.`;
}

export function investRows(s: Series) {
  const L = s.p.length - 1, now = s.p[L]!;
  const rows: [string, number][] = [["A year ago", 365], ["3 years ago", 1095], ["5 years ago", 1826]].filter(([, d]) => L - (d as number) >= 0) as [string, number][];
  rows.push([`The start, ${monthName(s.start)}`, L]);
  const line = ([label, d]: [string, number]) => {
    const i0 = L - d;
    const once = (1000 * now) / s.p[i0]!;
    // $1,000 in equal parts, one a month, evenly spaced from the start of the period.
    const n = Math.max(1, Math.round(d / (365.25 / 12)));
    const buys: number[] = [];
    for (let k = 0; k < n; k++) {
      const v = s.p[i0 + Math.round((k * d) / n)];
      if (v != null) buys.push(v);
    }
    const monthly = buys.reduce((v, p) => v + (1000 / buys.length) * (now / p), 0);
    const td = (v: number) => `<td>$${Math.round(v).toLocaleString("en-US")}</td><td>${pctSpan((v / 1000 - 1) * 100)}</td>`;
    return `<tr><th scope="row">${label}</th>${td(once)}${td(monthly)}</tr>`;
  };
  return `<tbody>${rows.map(line).join("")}</tbody>`;
}

export function fallsRows(s: Series, cut = 0.5) {
  const out: string[] = [];
  let peak = -1, low = -1;
  const date = (i: number) => dayName(iso(T(s.start) + i * DAY));
  const flush = (backAt: number | null) => {
    if (peak < 0 || low < 0) return;
    const fall = s.p[low]! / s.p[peak]! - 1;
    // Past falls of more than `cut`; the one under way from half that.
    if (-fall < (backAt == null ? cut / 2 : cut)) return;
    out.push(`<tr><th scope="row">${date(peak)}</th><td>${price(s.p[peak]!)}</td><td>${date(low)}</td><td>${price(s.p[low]!)}</td><td><span class="down">${MINUS}${Math.round(-fall * 100)}%</span></td><td>${whole(low - peak)}</td><td>${backAt == null ? "Not yet" : whole(backAt - peak)}</td></tr>`);
  };
  for (let i = 0; i < s.p.length; i++) {
    const v = s.p[i];
    if (v == null) continue;
    if (peak < 0 || v > s.p[peak]!) {
      flush(i);
      peak = i;
      low = -1;
    } else if (low < 0 || v < s.p[low]!) low = i;
  }
  flush(null);
  if (!out.length) out.push(`<tr><td colspan="7">No fall of more than half since ${monthName(s.start)}.</td></tr>`);
  return `<tbody>${out.join("")}</tbody>`;
}

/**
 * Every `step` days counting back from index `end`, oldest first, ceil(n / step) values
 * (indexes before 0 come out null).
 */
function sample<T>(n: number, step: number, end: number, f: (i: number) => T | null) {
  const count = Math.ceil(n / step);
  const out: (T | null)[] = [];
  for (let k = 0; k < count; k++) {
    const i = end - step * (count - 1 - k);
    out.push(i >= 0 ? f(i) : null);
  }
  return out;
}

const logRet = (s: Series, i: number) => {
  const a = s.p[i], b = s.p[i - 1];
  return a != null && b != null && a > 0 && b > 0 ? Math.log(a / b) : null;
};

function stdev(xs: number[]) {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Annualised volatility (%) of the `n` daily moves to index i. */
function volAt(s: Series, i: number, n: number) {
  if (i - n + 1 < 1) return null;
  const xs: number[] = [];
  for (let j = i - n + 1; j <= i; j++) {
    const r = logRet(s, j);
    if (r != null) xs.push(r);
  }
  return xs.length >= n * 0.7 ? sig(stdev(xs) * Math.sqrt(365) * 100, 3) : null;
}
export const yearVol = (s: Series) => volAt(s, s.p.length - 1, 365);

const sig = (v: number, n = 4) => Number(v.toPrecision(n));

/** A chart value every day for up to two years of history, else every 3 days. */
export const chartStep = (n: number) => (n > 730 ? 3 : 1);

/** Bitcoin on the coin's days (btc must end on the same day as the coin, today's price included). */
export function alignBtc(coin: Series, btc: Series): Series {
  const off = Math.round((T(coin.start) - T(btc.start)) / DAY);
  return { start: coin.start, p: coin.p.map((_, i) => btc.p[i + off] ?? null) };
}

/**
 * The charts' data, a value every 3 days. The price in bitcoin runs to today; volatility (30 days)
 * and the 90-day correlation with Bitcoin run to yesterday, the last complete day.
 */
export function charts(coin: Series, btc: Series, name: string) {
  const b = alignBtc(coin, btc);
  const n = coin.p.length, L = n - 1;
  const step = chartStep(n);
  const vsbtc = sample(n, step, L, (i) => (coin.p[i] != null && b.p[i] ? sig(coin.p[i]! / b.p[i]!) : null));
  const corr = sample(n, step, L - 1, (i) => {
    if (i - 89 < 1) return null;
    const xs: number[] = [], ys: number[] = [];
    for (let j = i - 89; j <= i; j++) {
      const x = logRet(coin, j), y = logRet(b, j);
      if (x != null && y != null) (xs.push(x), ys.push(y));
    }
    if (xs.length < 60) return null;
    const mx = xs.reduce((a, c) => a + c, 0) / xs.length, my = ys.reduce((a, c) => a + c, 0) / ys.length;
    let sxy = 0, sxx = 0, syy = 0;
    xs.forEach((x, k) => ((sxy += (x - mx) * (ys[k] - my)), (sxx += (x - mx) ** 2), (syy += (ys[k] - my) ** 2)));
    return sxx && syy ? sig(sxy / Math.sqrt(sxx * syy), 3) : null;
  });
  return {
    vsbtc: { t0: coin.start, step, fmt: "btc", y0: 0, s: [{ v: vsbtc, label: "now" }] },
    corr: { t0: coin.start, step, fmt: "ratio", y0: -0.5, y1: 1, hl: [0], s: [{ v: corr, label: "now" }] },
    vol: {
      t0: coin.start, step, fmt: "pct", y0: 0,
      s: [
        { v: sample(n, step, L - 1, (i) => volAt(b, i, 30)), label: "Bitcoin", style: "dash", alpha: 0.6 },
        { v: sample(n, step, L - 1, (i) => volAt(coin, i, 30)), label: name },
      ],
    },
  };
}

export { lastDay, back, chg, at };
