// The "league" edge function: the day's league session, played against a market only the server knows.
// POST /functions/v1/league with the player's token and {action}:
//   start               opens today's session (or picks it up again): {day, dt, cal, fills}
//   bars {from}         the bars released so far from `from`, the calendar figures out by then, and how long to wait
//   order {k, sd, q}    a market order at the last bar's close: {ok, q, price} or {error: "power" | "closed"}
//   finish              scores the session once its last bar is out: {ok, points}
//   replay {handle,day} a finished session in five-minute bars with its fills
// The market comes from the same generator as the page (gen.js is public/assets/js/session-gen.js, copied by
// collector/supabase-config.ts), seeded with LEAGUE_SECRET and the day, so no one can know it in advance.
// Deploy: supabase functions deploy league --no-verify-jwt   (it checks the token itself; see supabase/README.md)

import { createClient } from "jsr:@supabase/supabase-js@2";
import "./gen.js";

// deno-lint-ignore no-explicit-any
const G = (globalThis as any).FeralGen;
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const SECRET = Deno.env.get("LEAGUE_SECRET") ?? "";

const N: number = G.N; // 390 one-minute bars, 9:30 to 4:00
const DT = 1200; // milliseconds per bar: a session lasts under eight minutes
const CASH = 100_000;
const LEVER = 2; // gross exposure up to twice the equity
const COST = 1e-4; // a fill is one basis point worse than the close

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { ...CORS, "Content-Type": "application/json" } });
const nyDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
const isOpen = (d: string) => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return w > 0 && w < 6; };
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

interface Market { sess: Record<string, { o: number[]; h: number[]; l: number[]; c: number[]; v: number[] }>; cal: { m: number; act: string | null }[] }
const cache = new Map<string, Market>();
function market(day: string): Market {
  let m = cache.get(day);
  if (!m) {
    const seed = hash(`${SECRET}|${day}`);
    m = { sess: G.session(G.mulberry(seed), G.mulberry(hash("p" + seed))), cal: G.calendar(G.regime(G.mulberry(seed))) };
    if (cache.size > 8) cache.clear();
    cache.set(day, m);
  }
  return m;
}
/** Bars out so far: the first at the start, then one every DT. */
const released = (started: string) => Math.min(N, Math.floor((Date.now() - Date.parse(started)) / DT) + 1);
const round =(x: number, dp: number) => +x.toFixed(dp);
const barRow = (m: Market, i: number) => G.UNI.map((u: { k: string; dp: number }) => { const s = m.sess[u.k]; return [round(s.o[i], u.dp + 2), round(s.h[i], u.dp + 2), round(s.l[i], u.dp + 2), round(s.c[i], u.dp + 2), Math.round(s.v[i])]; });
const valued = (m: Market, pos: Record<string, number>, i: number) => {
  let net = 0, gross = 0;
  for (const [k, q] of Object.entries(pos)) { const v = q * m.sess[k].c[i]; net += v; gross += Math.abs(v); }
  return { net, gross };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  // Without a real LEAGUE_SECRET anyone could compute the day's market from the public code: refuse to run.
  if (SECRET.length < 16) { console.error("LEAGUE_SECRET is missing or too short"); return json({ error: "server" }); }
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = await db.auth.getUser(token);
    if (!auth?.user) return json({ error: "signin" });
    const body = await req.json().catch(() => ({}));
    const { data: me } = await db.from("players").select("id, handle, admin, banned").eq("id", auth.user.id).maybeSingle();
    if (body.action === "replay") return json(await replay(me, body));
    if (!me) return json({ error: "name" });
    if (me.banned) return json({ error: "banned" });
    const day = nyDay();
    if (!isOpen(day)) return json({ error: "closed" });
    let { data: s } = await db.from("sessions").select("*").eq("user_id", me.id).eq("day", day).maybeSingle();
    const m = market(day);

    if (body.action === "start") {
      if (s && s.points != null) return json({ error: "played" });
      if (!s) {
        await db.rpc("_ensure_seat", { uid: me.id });
        const ins = await db.from("sessions").insert({ user_id: me.id, day }).select().single();
        s = ins.data ?? (await db.from("sessions").select("*").eq("user_id", me.id).eq("day", day).single()).data;
      }
      return json({ day, dt: DT, cal: m.cal.map((c) => ({ ...c, act: null })), fills: s.fills });
    }
    if (!s) return json({ error: "server" });

    if (body.action === "bars") {
      const out = released(s.started_at);
      const from = Math.max(0, Math.min(Math.floor(+body.from || 0), N));
      const to = Math.min(out, from + 60);
      const bars = [];
      for (let i = from; i < to; i++) bars.push(barRow(m, i));
      const news = m.cal.filter((c) => c.m < out).map((c) => ({ m: c.m, act: c.act }));
      const wait = to < out ? 0 : DT - ((Date.now() - Date.parse(s.started_at)) % DT);
      return json({ from, bars, news, wait });
    }

    if (body.action === "order") {
      if (s.points != null || Date.now() - Date.parse(s.started_at) >= N * DT) return json({ error: "closed" });
      const u = G.UNI.find((x: { k: string }) => x.k === body.k);
      const sd = +body.sd > 0 ? 1 : -1, q = +body.q;
      if (!u || !(q > 0) || !Number.isFinite(q)) return json({ error: "server" });
      const i = released(s.started_at) - 1;
      const price = round(m.sess[u.k].c[i] * (1 + sd * COST), u.dp + 2);
      const before = valued(m, s.pos, i);
      const pos = { ...s.pos, [u.k]: (s.pos[u.k] ?? 0) + sd * q };
      if (Math.abs(pos[u.k]) < 1e-9) delete pos[u.k];
      const cash = +s.cash - sd * q * price;
      const after = valued(m, pos, i);
      // an order that adds exposure must stay within the buying power; one that reduces it always goes
      if (after.gross > before.gross && after.gross > LEVER * (cash + after.net)) return json({ error: "power" });
      const fills = [...s.fills, { k: u.k, sd, q, price, bar: i }];
      const up = await db.from("sessions").update({ pos, cash, fills }).eq("user_id", me.id).eq("day", day).is("points", null);
      if (up.error) return json({ error: "server" });
      return json({ ok: true, q, price });
    }

    if (body.action === "finish") {
      if (s.points != null) return json({ ok: true, points: +s.points });
      if (released(s.started_at) < N) return json({ error: "early" });
      const i = N - 1;
      const equity = +s.cash + valued(m, s.pos, i).net;
      const ret = (equity / CASH - 1) * 100;
      // the market from the first price a player can trade at (the first bar's close) to the last
      const spx = (m.sess.SPX.c[i] / m.sess.SPX.c[0] - 1) * 100;
      const points = round(ret - spx, 4);
      await db.from("sessions").update({ points, ret: round(ret, 4), finished_at: new Date().toISOString() }).eq("user_id", me.id).eq("day", day).is("points", null);
      return json({ ok: true, points });
    }
    return json({ error: "server" });
  } catch (e) {
    console.error(e);
    return json({ error: "server" });
  }
});

// deno-lint-ignore no-explicit-any
async function replay(me: any, b: any) {
  const handle = String(b.handle ?? ""), day = String(b.day ?? "");
  if (!/^[A-Za-z0-9._]{3,20}$/.test(handle) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "none" };
  const { data: p } = await db.from("players").select("id, handle").ilike("handle", handle.replace(/[_%\\]/g, "\\$&")).maybeSingle();
  if (!p) return { error: "none" };
  const own = me && me.id === p.id;
  if (!own && !me?.admin && day >= nyDay()) return { error: "soon" };
  const { data: s } = await db.from("sessions").select("points, fills").eq("user_id", p.id).eq("day", day).maybeSingle();
  if (!s || s.points == null) return { error: "none" };
  const m = market(day);
  const keys = [...new Set(["SPX", ...s.fills.map((f: { k: string }) => f.k)])];
  const bars: Record<string, number[][]> = {};
  for (const k of keys) {
    const x = m.sess[k], dp = G.UNI.find((u: { k: string }) => u.k === k).dp + 2, out: number[][] = [];
    for (let j = 0; j < N; j += 5) {
      const e = Math.min(N, j + 5);
      out.push([round(x.o[j], dp), round(Math.max(...x.h.slice(j, e)), dp), round(Math.min(...x.l.slice(j, e)), dp), round(x.c[e - 1], dp)]);
    }
    bars[k] = out;
  }
  return { handle: p.handle, day, points: +s.points, fills: s.fills, bars };
}
