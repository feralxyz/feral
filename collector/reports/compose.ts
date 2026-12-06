// The close note's words, from the fact pack alone, by fixed rules (no language model).
// Every number quoted is read from the pack; the rules only choose which facts to state and the verbs.

import type { Fact, Pack } from "./facts";
import { NAMES } from "./facts";

export const abs2 = (v: number) => Math.abs(v).toFixed(2);
export const sgn2 = (v: number) => `${v < 0 ? "−" : "+"}${abs2(v)}`;
export const lvl = (v: number, dp = 2) => v.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const bp = (v: number) => `${Math.abs(v)}bp`;
// items that hold commas themselves are set off with semicolons
const list = (a: string[]) => (a.length < 2 ? a.join("") : a.some((x) => x.includes(",")) ? `${a.slice(0, -1).join("; ")}; and ${a[a.length - 1]}` : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const num = (n: number) => WORDS[n] ?? String(n);

/** "rose 1.47%", "fell 0.21%", "was flat" */
export function moved(x: Fact, strong = false) {
  if (Math.abs(x.chg) < 0.05) return "was flat";
  const big = Math.abs(x.chg) >= 2;
  const verb = x.chg > 0 ? (strong && big ? "jumped" : "rose") : strong && big ? "dropped" : "fell";
  return `${verb} ${abs2(x.chg)}%`;
}
const to = (x: Fact) => `to ${lvl(x.close, x.dp)}`;
const unchanged = (c: number) => Math.abs(c) < 0.05;

function streakText(x: Fact) {
  const s = Math.abs(x.streak);
  if (s < 3) return "";
  return x.streak > 0 ? `, a ${ordinal(s)} straight session higher` : `, a ${ordinal(s)} straight session lower`;
}
const ordinal = (n: number) => (["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][n] ?? `${n}th`);
const hiLo = (x: Fact) => (x.newHi ? ", a fresh 52-week high" : x.newLo ? ", a fresh 52-week low" : "");
const vsMa = (x: Fact, ma: "ma50" | "ma200") => (x[ma] ? (x.close / x[ma]! - 1) * 100 : null);
const offHigh = (x: Fact) => (1 - x.close / x.hi52) * 100;

export interface Chart { title: string; caption: string; rows: { label: string; chg: number; close?: number; dp?: number }[] }
export interface Note {
  title: string; lede: string; takeaways: string[]; desk: string[]; watch: string[];
  sections: { id: string; h: string; paras: string[]; chart?: Chart; curve?: boolean }[];
  moves: Chart; movers: Chart;
  kpi: { name: string; level: string; chg: string; dir?: "up" | "down" }[];
  risk: number; riskWord: string; breadth: [number, number, number];
  mk: Record<string, { rows: { l: string; v: number; c: number; bp: boolean }[]; said: string }>;
}

/** Risk barometer: the day's moves, each scaled by its usual daily move, signed so that + is risk-on. */
function riskScore(p: Pack) {
  const legs: [string, number][] = [["^GSPC", 1], ["^NDX", 1], ["^RUT", 1], ["HYG", 1], ["BTC-USD", 1], ["^VIX", -1], ["GC=F", -0.5], ["TLT", -0.5], ["DX-Y.NYB", -0.5]];
  let s = 0, n = 0;
  for (const [k, w] of legs) {
    const x = p.f[k];
    if (!x) continue;
    const sd = Math.sqrt(x.rets.reduce((a, r) => a + r * r, 0) / x.rets.length) * 100 || 1;
    s += w * Math.max(-3, Math.min(3, x.chg / sd)); n += Math.abs(w);
  }
  const v = n ? s / n : 0;
  return { v, word: v <= -0.3 ? "Defensive" : v >= 0.3 ? "Risk-on" : "Mixed" };
}

function corr(da: Record<string, number>, db: Record<string, number>) {
  // weekly-ish alignment: only the days both markets traded
  const days = Object.keys(da).filter((d) => d in db).sort().slice(-60);
  const n = days.length;
  if (n < 20) return null;
  const x = days.map((d) => da[d]), y = days.map((d) => db[d]);
  const mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

export function compose(p: Pack, upcoming: string[]): Note {
  const F = (k: string) => p.f[k];
  const spx = F("^GSPC"), ndx = F("^NDX"), dji = F("^DJI"), rut = F("^RUT"), vix = F("^VIX");
  const have = (...k: string[]) => k.map(F).filter(Boolean) as Fact[];
  // a market shut on the session (a local holiday) has no change to report
  const group = (g: string) => Object.values(p.f).filter((x) => x.g === g && x.d === p.date);
  const up = p.watch.filter((w) => !unchanged(w.chg) && w.chg > 0).length, dn = p.watch.filter((w) => !unchanged(w.chg) && w.chg < 0).length;
  const flat = p.watch.length - up - dn;
  const risk = riskScore(p);
  const sectors = group("sector").sort((a, b) => b.chg - a.chg);
  const best = sectors[0], worst = sectors[sectors.length - 1];
  const t10 = p.curve.find((c) => c.id === "DGS10"), t2 = p.curve.find((c) => c.id === "DGS2"), t30 = p.curve.find((c) => c.id === "DGS30"), t3m = p.curve.find((c) => c.id === "DGS3MO"), t5 = p.curve.find((c) => c.id === "DGS5");
  const btc = F("BTC-USD"), gold = F("GC=F"), wti = F("CL=F"), brent = F("BZ=F"), dxy = F("DX-Y.NYB"), eur = F("EURUSD=X");
  const dateLong = new Date(p.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const dShort = new Date(p.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const sentences: string[] = [];

  // ---- headline and lede ----
  const eqWord = !spx ? "" : spx.chg <= -1 ? "Stocks fall" : spx.chg >= 1 ? "Stocks rally" : spx.chg < -0.2 ? "Stocks slip" : spx.chg > 0.2 ? "Stocks edge higher" : "Stocks hold flat";
  const lead = sectors.length && Math.abs(worst.chg) > Math.abs(best.chg) && worst.chg < -1 ? `as ${worst.n.toLowerCase()} leads the losses` : best?.chg > 1 ? `as ${best.n.toLowerCase()} leads` : "";
  const extra: string[] = [];
  if (vix && Math.abs(vix.chg) >= 8) extra.push(vix.chg > 0 ? "volatility jumps" : "volatility eases");
  if (t10 && Math.abs(t10.chg ?? 0) >= 5) extra.push(t10.chg! < 0 ? "Treasuries rally" : "yields climb");
  if (btc && Math.abs(btc.chg) >= 5) extra.push(btc.chg < 0 ? "bitcoin slides" : "bitcoin surges");
  let title = [eqWord, lead].filter(Boolean).join(" ");
  if (extra.length) title += `${lead ? "," : ""} ${list(extra.slice(0, 2))}`;
  title = title.trim() || "The session at the close";

  const ledeParts: string[] = [];
  if (spx) ledeParts.push(`The S&P 500 ${moved(spx)} ${to(spx)}${ndx ? ` and the Nasdaq 100 ${moved(ndx)}` : ""}${t10 ? `, while the 10-year Treasury yield ${t10.chg! < 0 ? "fell" : t10.chg! > 0 ? "rose" : "held"}${t10.chg ? ` ${bp(t10.chg)}` : ""} to ${t10.v.toFixed(2)}%` : ""}.`);
  ledeParts.push(`Our risk barometer reads ${sgn2(risk.v)}, ${risk.word.toLowerCase()}, and ${up} of the ${p.watch.length} large caps we track rose.`);
  const lede = ledeParts.join(" ");

  // ---- the sections ----
  const sections: Note["sections"] = [];
  const eq: string[] = [];
  if (spx && ndx) {
    const s1 = `The S&P 500 ${moved(spx)} ${to(spx)} and the Nasdaq 100 ${moved(ndx)}${streakText(spx)}.`;
    const s2 = [dji && `the Dow ${moved(dji)}`, rut && `the Russell 2000 ${moved(rut)}${streakText(rut)}`].filter(Boolean) as string[];
    eq.push(`${s1}${s2.length ? ` ${cap(list(s2))}.` : ""} Breadth on our watchlist of US large caps: ${up} advancers against ${dn} decliners${flat ? `, ${flat} unchanged` : ""}.`);
  }
  if (sectors.length) {
    const ups = sectors.filter((s) => s.chg > 0), dns = sectors.filter((s) => s.chg < 0);
    let t = `${best.n} ${moved(best)}, the day's best sector, and ${worst.n.toLowerCase()} ${moved(worst)}, the worst; ${num(ups.length)} of ${num(sectors.length)} sectors rose.`;
    const rsp = F("RSP"), iwd = F("IWD"), iwf = F("IWF");
    if (rsp && spx) {
      const gap = rsp.chg - spx.chg;
      if (Math.abs(gap) >= 0.3) t += ` The equal-weight S&P 500 ${moved(rsp)}, ${abs2(gap)} points ${gap > 0 ? "better" : "worse"} than the cap-weighted index, so ${gap > 0 ? "the largest names did more of the falling" : "the largest names carried the day"}${gap > 0 === spx.chg > 0 ? "" : ""}.`;
    }
    if (iwd && iwf) {
      const g = iwd.chg - iwf.chg;
      if (Math.abs(g) >= 0.3) t += ` ${g > 0 ? "Value" : "Growth"} beat ${g > 0 ? "growth" : "value"} by ${abs2(g)} points (Russell 1000 Value ${sgn2(iwd.chg)}%, Growth ${sgn2(iwf.chg)}%).`;
    }
    const styl = have("MTUM", "USMV", "QUAL");
    if (styl.length === 3) t += ` Among factor funds, ${styl.map((x) => `${x.n} ${moved(x)}`).join(", ")}.`;
    eq.push(t);
  }
  sections.push({ id: "equities", h: "Equities", paras: eq, chart: sectors.length ? { title: "S&P 500 sectors", caption: `Sector ETFs, Yahoo Finance, change at the close, ${dShort}.`, rows: sectors.map((s) => ({ label: s.n, chg: s.chg, close: s.close })) } : undefined });

  // rates
  const rates: string[] = [];
  if (p.curve.length) {
    const moves = p.curve.filter((c) => c.chg != null);
    const avgChg = moves.reduce((s, c) => s + c.chg!, 0) / (moves.length || 1);
    const dir = avgChg <= -3 ? "Treasuries rallied" : avgChg >= 3 ? "Treasuries sold off" : "Treasury yields were little changed";
    const pts = [t2, t5, t10, t30].filter(Boolean) as typeof p.curve;
    rates.push(`${dir}: ${list(pts.map((c) => `the ${c.n.replace(" year", "-year")} ${c.chg! < 0 ? "fell" : c.chg! > 0 ? "rose" : "held"}${c.chg ? ` ${bp(c.chg)}` : ""} to ${c.v.toFixed(2)}%`))}.${t2 && t10 ? ` The 2s10s spread is ${Math.round((t10.v - t2.v) * 100)}bp.` : t3m && t10 ? ` The 3m10y spread is ${Math.round((t10.v - t3m.v) * 100)}bp.` : ""}`);
    const b = p.be;
    if (b.be10 || b.tips10) rates.push(`${b.be10 ? `The 10-year breakeven ${b.be10[1] < 0 ? "fell" : b.be10[1] > 0 ? "rose" : "held"}${b.be10[1] ? ` ${bp(b.be10[1])}` : ""} to ${b.be10[0].toFixed(2)}%` : ""}${b.be10 && b.tips10 ? " and the" : b.tips10 ? "The" : ""}${b.tips10 ? ` 10-year real yield (TIPS) ${b.tips10[1] < 0 ? "fell" : b.tips10[1] > 0 ? "rose" : "held"}${b.tips10[1] ? ` ${bp(b.tips10[1])}` : ""} to ${b.tips10[0].toFixed(2)}%` : ""}.`);
    const tlt = F("TLT");
    if (tlt) rates.push(`Long Treasuries (TLT) ${moved(tlt)}.`);
  }
  sections.push({ id: "rates", h: "Rates", paras: rates, curve: p.curve.length > 2 });

  // credit
  const cr = group("credit").sort((a, b) => b.chg - a.chg);
  if (cr.length) {
    const ig = F("LQD"), hy = F("HYG");
    let t = `${cap(list(cr.filter((x) => !x.n.includes("UST")).map((x) => `${x.n.replace(/ \(.*\)/, "")} (${x.sym}) ${moved(x)}`)))}.`;
    if (ig && hy && spx) {
      const stress = hy.chg < -0.3 && spx.chg < -0.5;
      t += stress ? " High yield fell with equities, so the selling reached credit." : spx.chg < -0.5 && hy.chg > -0.15 ? " High yield held up against the equity move, so the stress stayed out of credit." : "";
    }
    sections.push({ id: "credit", h: "Credit", paras: [t], chart: { title: "Credit proxies", caption: `Listed ETFs as proxies for each segment; Yahoo Finance, change at the close, ${dShort}.`, rows: cr.map((x) => ({ label: x.n, chg: x.chg, close: x.close })) } });
  }

  // FX
  const fx = group("fx");
  if (fx.length) {
    const parts: string[] = [];
    if (dxy) parts.push(`The dollar index ${moved(dxy)} ${to(dxy)}${hiLo(dxy)}`);
    if (eur) parts.push(`the euro ${moved(eur)} ${to(eur)}${hiLo(eur)}`);
    const gbp = F("GBPUSD=X"); if (gbp) parts.push(`sterling ${moved(gbp)} ${to(gbp)}${hiLo(gbp)}`);
    const jpy = F("USDJPY=X"); if (jpy) parts.push(`USD/JPY ${moved(jpy)} ${to(jpy)}${hiLo(jpy)}`);
    let t = `${list(parts)}.`;
    const em = have("USDMXN=X", "USDBRL=X", "USDCNY=X").filter((x) => Math.abs(x.chg) >= 0.3);
    if (em.length) t += ` In emerging markets, ${list(em.map((x) => `${x.n} ${moved(x)}${hiLo(x)}`))}.`;
    sections.push({ id: "fx", h: "FX", paras: [t], chart: { title: "Currencies", caption: `Yahoo Finance, change at the New York close. A rise in USD/xxx is a stronger dollar, ${dShort}.`, rows: fx.sort((a, b) => b.chg - a.chg).map((x) => ({ label: x.n, chg: x.chg, close: x.close, dp: x.dp })) } });
  }

  // commodities
  const cm = group("cmd");
  if (cm.length) {
    const ps: string[] = [];
    if (wti && brent) ps.push(`Oil ${wti.chg < 0 === brent.chg < 0 ? (wti.chg < 0 ? "fell" : "rose") : "was mixed"}: WTI ${moved(wti)} to ${lvl(wti.close)} and Brent ${moved(brent)} to ${lvl(brent.close)}${streakText(wti)}.`);
    const ng = F("NG=F"); if (ng) ps.push(`Natural gas ${moved(ng)}.`);
    if (gold) ps.push(`Gold ${moved(gold)} to ${lvl(gold.close)}${streakText(gold)}${hiLo(gold)}${!gold.newHi && offHigh(gold) > 5 ? `, ${abs2(offHigh(gold))}% below its 52-week high` : ""}.`);
    const si = F("SI=F"), hg = F("HG=F"); if (si || hg) ps.push(`${cap(list([si && `silver ${moved(si)}`, hg && `copper ${moved(hg)}`].filter(Boolean) as string[]))}.`);
    const ag = group("agri"); if (ag.length) ps.push(`In grains, ${list(ag.map((x) => `${x.n.toLowerCase()} ${moved(x)}`))}.`);
    sections.push({ id: "commodities", h: "Commodities", paras: [ps.join(" ")], chart: { title: "Commodities", caption: `Front-month futures, Yahoo Finance, change at the close, ${dShort}.`, rows: cm.sort((a, b) => b.chg - a.chg).map((x) => ({ label: x.n, chg: x.chg, close: x.close, dp: x.dp })) } });
  }

  // volatility
  const vo = group("vol");
  if (vix) {
    const v9 = F("^VIX9D"), v3 = F("^VIX3M"), vv = F("^VVIX"), mv = F("^MOVE");
    let t = `The VIX ${moved(vix, true)} ${to(vix)}.`;
    if (v9 && v3) t += v9.close > v3.close ? ` The 9-day VIX (${lvl(v9.close)}) is above the 3-month (${lvl(v3.close)}), an inverted term structure that marks near-term stress.` : ` The term structure slopes upward, the 9-day VIX at ${lvl(v9.close)} against ${lvl(v3.close)} for 3 months.`;
    if (vv) t += ` VVIX ${moved(vv)} ${to(vv)}.`;
    if (mv) t += ` In rates, the MOVE index ${moved(mv)} ${to(mv)}.`;
    sections.push({ id: "volatility", h: "Volatility", paras: [t], chart: { title: "Volatility indices", caption: `Yahoo Finance, change at the close, ${dShort}.`, rows: vo.sort((a, b) => b.chg - a.chg).map((x) => ({ label: x.n, chg: x.chg, close: x.close })) } });
  }

  // digital assets
  const cy = group("crypto");
  if (btc) {
    const others = cy.filter((x) => x.sym !== "BTC-USD");
    let t = `Bitcoin ${moved(btc, true)} ${to(btc)}${hiLo(btc)}${others.length ? `; ${list(others.map((x) => `${x.n} ${moved(x)}`))}` : ""}.`;
    const m50 = vsMa(btc, "ma50");
    if (m50 != null) t += ` Bitcoin is ${abs2(m50)}% ${m50 < 0 ? "below" : "above"} its 50-day average and ${abs2(offHigh(btc))}% below its 52-week high.`;
    sections.push({ id: "digital", h: "Digital assets", paras: [t], chart: { title: "Digital assets", caption: `Yahoo Finance, daily change (UTC days), ${dShort}.`, rows: cy.sort((a, b) => b.chg - a.chg).map((x) => ({ label: x.n, chg: x.chg, close: x.close, dp: x.dp })) } });
  }

  // international
  const intl: string[] = [];
  const region = (g: string, nm: string) => {
    const xs = group(g);
    if (!xs.length) return;
    const a = xs.reduce((s, x) => s + x.chg, 0) / xs.length, upN = xs.filter((x) => x.chg > 0).length;
    const s = [...xs].sort((x, y) => y.chg - x.chg);
    const hi = xs.filter((x) => x.newHi).map((x) => x.n);
    intl.push(`${nm}: ${upN} of ${xs.length} indices rose, an average change of ${sgn2(a)}%. ${s[0].n} did best (${sgn2(s[0].chg)}%) and ${s[s.length - 1].n} worst (${sgn2(s[s.length - 1].chg)}%).${hi.length ? ` ${list(hi)} closed at a 52-week high.` : ""}`);
  };
  region("asia", "Asia-Pacific"); region("europe", "Europe"); region("americas", "Elsewhere in the Americas");
  const glob = [...group("asia"), ...group("europe"), ...group("americas"), ...(spx ? [spx] : [])].filter((x) => ["^FTSE", "^GDAXI", "^STOXX50E", "^GSPTSE", "^BVSP", "^HSI", "^N225", "^KS11", "^GSPC"].includes(x.sym));
  if (intl.length) sections.push({ id: "international", h: "International", paras: intl, chart: { title: "Global equity indices", caption: `Yahoo Finance, change at each local close, ${dShort}.`, rows: glob.filter((x) => x.sym !== "^GSPC").sort((a, b) => b.chg - a.chg).map((x) => ({ label: x.n, chg: x.chg, close: x.close })) } });

  // correlation
  if (spx) {
    const pairs = ["^STOXX50E", "^GSPTSE", "^HSI", "BTC-USD", "TLT", "GC=F"].map((k) => [F(k), F(k) && corr(spx.dated, F(k)!.dated)] as const).filter(([x, c]) => x && c != null);
    const t = pairs.length ? `Over the past 60 sessions the S&P 500's daily moves correlate ${list(pairs.map(([x, c]) => `${(c as number) < 0 ? "−" : ""}${Math.abs(c as number).toFixed(2)} with ${x!.n}`))}.` : "";
    sections.push({ id: "correlation", h: "Correlation", paras: [`The risk barometer reads ${sgn2(risk.v)}, ${risk.word.toLowerCase()}: it weighs the day's moves in stocks, high yield, bitcoin, the VIX, gold, long Treasuries and the dollar, each against its own usual daily move. ${t}`.trim()] });
  }

  // ---- takeaways, desk view, what we watch ----
  const take: string[] = [];
  if (spx) take.push(`The S&P 500 ${moved(spx)} to ${lvl(spx.close)}${ndx ? ` and the Nasdaq 100 ${moved(ndx)}` : ""}.`);
  if (sectors.length) take.push(`${best.n} led the sectors (${sgn2(best.chg)}%) and ${worst.n.toLowerCase()} trailed (${sgn2(worst.chg)}%).`);
  if (t10) take.push(`The 10-year Treasury yield ${t10.chg! < 0 ? "fell" : t10.chg! > 0 ? "rose" : "held"}${t10.chg ? ` ${bp(t10.chg)}` : ""} to ${t10.v.toFixed(2)}%.`);
  const bigIntl = [...group("asia"), ...group("europe")].sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg))[0];
  if (bigIntl && Math.abs(bigIntl.chg) >= 1) take.push(`${bigIntl.n} ${moved(bigIntl)}, the largest move among the major benchmarks abroad.`);
  if (vix && btc) take.push(`The VIX ${moved(vix)} and bitcoin ${moved(btc)}${hiLo(btc)}.`);

  const desk: string[] = [];
  if (spx) {
    const a50 = vsMa(spx, "ma50"), a200 = vsMa(spx, "ma200");
    if (a50 != null && a200 != null) desk.push(`The S&P 500 closed ${abs2(a50)}% ${a50 < 0 ? "below" : "above"} its 50-day average and ${abs2(a200)}% ${a200 < 0 ? "below" : "above"} its 200-day average, ${abs2(offHigh(spx))}% from its 52-week high.${ndx ? ` The Nasdaq 100 is ${abs2(offHigh(ndx))}% from its own high.` : ""}`);
    const movers = [...p.watch].sort((a, b) => b.chg - a.chg);
    const top = movers.filter((w) => w.chg > 0).slice(0, 3), bot = movers.filter((w) => w.chg < 0).slice(-3).reverse();
    if (top.length || bot.length) desk.push(`On the watchlist, ${[bot.length && `${list(bot.map((w) => NAMES[w.t]))} fell the most (down ${abs2(bot[bot.length - 1].chg)}% to ${abs2(bot[0].chg)}%)`, top.length && `${list(top.map((w) => NAMES[w.t]))} rose the most`].filter(Boolean).join(", while ")}. ${up > dn * 2 ? "The gains were broad." : dn > up * 2 ? "The losses were broad." : "Breadth was mixed."}`);
  }

  const watch = [...upcoming];
  if (spx && spx.ma200) watch.push(spx.close > spx.ma200 ? `Whether the S&P 500 holds above its 200-day average, ${abs2((1 - spx.ma200 / spx.close) * 100)}% below the last close.` : `Whether the S&P 500 gets back above its 200-day average, ${abs2((spx.ma200 / spx.close - 1) * 100)}% above the last close.`);

  // ---- KPI box, charts ----
  const kpi: Note["kpi"] = [];
  if (spx) kpi.push({ name: "S&P 500", level: lvl(spx.close), chg: `${sgn2(spx.chg)}%`, dir: spx.chg < 0 ? "down" : "up" });
  if (ndx) kpi.push({ name: "Nasdaq 100", level: lvl(ndx.close), chg: `${sgn2(ndx.chg)}%`, dir: ndx.chg < 0 ? "down" : "up" });
  if (t10) kpi.push({ name: "US 10Y yield", level: `${t10.v.toFixed(2)}%`, chg: `${t10.chg! < 0 ? "−" : "+"}${Math.abs(t10.chg!)}bp`, dir: t10.chg! < 0 ? "down" : "up" });
  if (vix) kpi.push({ name: "VIX", level: lvl(vix.close), chg: `${sgn2(vix.chg)}%`, dir: vix.chg < 0 ? "down" : "up" });
  kpi.push({ name: "Risk score", level: sgn2(risk.v), chg: risk.word });
  kpi.push({ name: "Breadth", level: `${up} / ${dn}`, chg: "up / down" });

  const movesRows = have("^VIX", "GC=F", "EURUSD=X", "^RUT", "^STOXX50E", "^GSPC", "CL=F", "^NDX", "^N225", "BTC-USD").sort((a, b) => b.chg - a.chg);
  const sorted = [...p.watch].sort((a, b) => b.chg - a.chg);
  const mov = [...sorted.filter((w) => w.chg > 0).slice(0, 5), ...sorted.filter((w) => w.chg < 0).slice(-5)];

  // ---- for the Connections panel ----
  const mkRow = (k: string, l: string) => { const x = F(k); return x ? { l, v: +x.close.toFixed(x.dp), c: +x.chg.toFixed(2), bp: false } : null; };
  const t10row = t10 ? { l: "US 10-year yield", v: +t10.v.toFixed(2), c: t10.chg ?? 0, bp: true } : null;
  const pick = (...r: any[]) => r.filter(Boolean);
  const said = (id: string) => sections.find((s) => s.id === id)?.paras[0] ?? "";
  const mk: Note["mk"] = {
    equities: { rows: pick(mkRow("^NDX", "Nasdaq 100"), mkRow("^GSPC", "S&P 500"), mkRow("^VIX", "VIX"), t10row), said: said("equities") },
    commodities: { rows: pick(mkRow("CL=F", "WTI crude"), mkRow("GC=F", "Gold"), t10row, mkRow("^GSPC", "S&P 500")), said: said("commodities") },
    rates: { rows: pick(t10row, mkRow("TLT", "Long Treasuries (TLT)"), mkRow("^GSPC", "S&P 500"), mkRow("DX-Y.NYB", "Dollar index")), said: said("rates") },
    fx: { rows: pick(mkRow("EURUSD=X", "EUR/USD"), mkRow("DX-Y.NYB", "Dollar index"), mkRow("USDJPY=X", "USD/JPY"), t10row), said: said("fx") },
    digital: { rows: pick(mkRow("BTC-USD", "Bitcoin"), mkRow("ETH-USD", "Ether"), mkRow("^NDX", "Nasdaq 100"), mkRow("^VIX", "VIX")), said: said("digital") },
  };

  for (const s of sections) for (const para of s.paras) sentences.push(...para.split(/(?<=\.)\s+(?=[A-Z])/));
  return {
    title, lede, takeaways: take.slice(0, 5), desk, watch: watch.slice(0, 5), sections,
    moves: { title: "The day's moves", caption: `Yahoo Finance, change at the close, ${dShort}.`, rows: movesRows.map((x) => ({ label: x.n, chg: x.chg, close: x.close, dp: x.dp })) },
    movers: { title: "Biggest gainers and losers", caption: `Feral watchlist of US large caps; Yahoo Finance, change at the close, ${dShort}.`, rows: mov.map((w) => ({ label: w.t, chg: w.chg })) },
    kpi, risk: risk.v, riskWord: risk.word, breadth: [up, dn, flat], mk, dateLong, dShort, sentences,
  } as Note & { dateLong: string; dShort: string; sentences: string[] };
}
