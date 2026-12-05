// Number and date formats of the crypto pages, as the old site wrote them.

export const MINUS = "−";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAY = 864e5;
export const T = (s: string) => Date.parse(`${s}T00:00:00Z`);
export const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

const commas = (n: number, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

/** "18 May 2021" */
export const dayName = (s: string | number) => {
  const d = new Date(typeof s === "number" ? s : T(s));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** "Oct 2020" */
export const monthName = (s: string) => {
  const d = new Date(T(s));
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** "5 Dec 2026, 05:07 UTC" */
export const stamp = (t: number) => `${dayName(t)}, ${new Date(t).toISOString().slice(11, 16)} UTC`;

/** Price: "$1,407", "$77.23", "$0.4330", "$0.000003". */
export const price = (p: number) =>
  "$" + (p >= 1000 ? commas(p) : p >= 1 ? p.toFixed(2) : p >= 0.0001 ? p.toFixed(4) : p.toFixed(6));
/** Price change: "$164.47", "$0.000002" (no sign). */
export const priceChange = (c: number) => "$" + (Math.abs(c) >= 0.01 ? commas(Math.abs(c), 2) : Math.abs(c).toFixed(6));
/** Money: "$1.2tn", "$172.1bn", "$289m", "$45k". */
export const money = (v: number) =>
  v >= 1e12 ? `$${(v / 1e12).toFixed(2)}tn` : v >= 1e9 ? `$${(v / 1e9).toFixed(1)}bn` : v >= 1e6 ? `$${Math.round(v / 1e6)}m` : `$${Math.round(v / 1e3)}k`;
/** Coin counts: "420,690.00bn", "15.4m", "950k". */
export const coins = (v: number) =>
  v >= 1e9 ? `${commas(v / 1e9, 2)}bn` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}m` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : commas(v);
export const whole = (v: number) => commas(Math.round(v));

/** css class of a change, after rounding to 1 dp. */
export const cls = (pct: number | null) => {
  if (pct == null) return "";
  const r = Math.round(pct * 10) / 10;
  return r > 0 ? "up" : r < 0 ? "down" : "";
};
/** "+4.2%", "−13.9%", "0.0%" */
export const signed = (pct: number, dp = 1) => {
  const r = Number(pct.toFixed(dp));
  return (r > 0 ? "+" : r < 0 ? MINUS : "") + Math.abs(r).toFixed(dp) + "%";
};
/** <span class="down">−13.9%</span>; ten-fold and more as <span class="up">&times;1,173</span>. */
export const pctSpan = (pct: number | null, dp = 1) =>
  pct == null
    ? '<span class="cs-none">n/a</span>'
    : pct >= 900
      ? `<span class="up">&times;${commas(1 + pct / 100)}</span>`
      : `<span class="${cls(pct)}">${signed(pct, dp)}</span>`;

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
