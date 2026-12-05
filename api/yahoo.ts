// Yahoo Finance's public JSON endpoints (no key). Most need nothing; quoteSummary needs a
// session cookie plus a "crumb", fetched once and reused until Yahoo rejects it.

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

export class UpstreamError extends Error {
  constructor(
    public code: "not_found" | "busy" | "upstream",
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    throw new UpstreamError("upstream", `Yahoo did not answer: ${(err as Error).message}`);
  }
  if (res.status === 429) throw new UpstreamError("busy", "Yahoo is rate-limiting", 60);
  if (res.status === 404) throw new UpstreamError("not_found", "Not found");
  if (res.status === 401 || res.status === 403) throw new UpstreamError("upstream", `Yahoo refused (${res.status})`);
  if (!res.ok) throw new UpstreamError("upstream", `Yahoo answered ${res.status}`);
  return (await res.json()) as T;
}

let session: { cookie: string; crumb: string; at: number } | null = null;

async function getSession(force = false) {
  if (session && !force && Date.now() - session.at < 6 * 3600_000) return session;
  const first = await fetch("https://fc.yahoo.com", { headers: { "User-Agent": UA }, redirect: "manual" });
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  if (!cookie) throw new UpstreamError("upstream", "Yahoo gave no session cookie");
  const res = await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { "User-Agent": UA, Cookie: cookie } });
  const crumb = (await res.text()).trim();
  if (!res.ok || !crumb || crumb.includes("<")) throw new UpstreamError(res.status === 429 ? "busy" : "upstream", "Yahoo gave no crumb", 60);
  session = { cookie, crumb, at: Date.now() };
  return session;
}

/** quoteSummary modules for one symbol, or null if Yahoo has no such symbol. */
export async function quoteSummary(symbol: string, modules: string[]): Promise<Record<string, any> | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = await getSession(attempt > 0);
    try {
      const j = await getJson<any>(
        `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${modules.join(",")}&crumb=${encodeURIComponent(s.crumb)}`,
        { Cookie: s.cookie },
      );
      return j.quoteSummary?.result?.[0] ?? null;
    } catch (err) {
      if (err instanceof UpstreamError && err.code === "not_found") return null;
      if (attempt === 0 && err instanceof UpstreamError && err.code === "upstream") continue; // stale crumb: get a new one
      throw err;
    }
  }
  return null;
}

export async function chart(symbol: string) {
  const j = await getJson<any>(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`);
  return j.chart?.result?.[0] ?? null;
}

export async function search(q: string, quotes: number, news: number) {
  return getJson<any>(
    `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=${quotes}&newsCount=${news}&enableFuzzyQuery=false`,
  );
}

/** Annual series, e.g. ["annualTotalRevenue", ...] -> { annualTotalRevenue: [{date, value}] } oldest first. */
export async function annual(symbol: string, types: string[]) {
  const now = Math.floor(Date.now() / 1000);
  const j = await getJson<any>(
    `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=${types.join(",")}&period1=1420070400&period2=${now}`,
  );
  const out: Record<string, { date: string; value: number }[]> = {};
  for (const s of j.timeseries?.result ?? []) {
    const type = s.meta?.type?.[0];
    if (!type) continue;
    out[type] = (s[type] ?? [])
      .filter((x: any) => x?.reportedValue?.raw != null)
      .map((x: any) => ({ date: x.asOfDate, value: x.reportedValue.raw }))
      .sort((a: any, b: any) => a.date.localeCompare(b.date));
  }
  return out;
}

export async function similar(symbol: string): Promise<string[]> {
  const j = await getJson<any>(`https://query2.finance.yahoo.com/v6/finance/recommendationsbysymbol/${encodeURIComponent(symbol)}`);
  return (j.finance?.result?.[0]?.recommendedSymbols ?? []).map((s: any) => s.symbol);
}
