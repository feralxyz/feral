// "feral-scheduler": a Cloudflare Worker that starts the site's GitHub Actions jobs on time.
// GitHub's own schedule skips or delays frequent runs (the 30-minute data job ran 3 times in a day),
// while Cloudflare's cron triggers fire reliably. On each trigger the Worker asks GitHub to run the
// matching workflow on main, as the "Run workflow" button does.
//
// Needs one secret, GITHUB_TOKEN: a fine-grained GitHub token for feralxyz/feral only, with
// "Actions: Read and write" and nothing else. Set and deploy it as workers/scheduler/README.md says.

interface Env {
  GITHUB_TOKEN: string;
  REPO: string; // "feralxyz/feral", from wrangler.toml
}

/** Each cron trigger (wrangler.toml) and the workflow it starts. Times are UTC. */
export const JOBS: Record<string, string> = {
  "*/30 * * * *": "collect.yml", // tiles, detail pages, crypto live figures: every 30 minutes
  "0 10 * * *": "calendar.yml", // calendar week pages: daily, before the European releases
  "15 5 * * *": "deploy.yml", // daily rebuild once Coin Metrics has yesterday's closes
  "30 22 * * 1-5": "reports.yml", // close note and FX analysis after each US session
};

export async function dispatch(env: Env, workflow: string, fetcher: typeof fetch = fetch) {
  const r = await fetcher(`https://api.github.com/repos/${env.REPO}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "feral-scheduler",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  // GitHub answers 204 No Content when the run is queued
  if (r.status !== 204) throw new Error(`${workflow}: GitHub answered ${r.status} ${(await r.text()).slice(0, 200)}`);
}

export default {
  async scheduled(event: { cron: string }, env: Env, ctx: { waitUntil(p: Promise<unknown>): void }) {
    const workflow = JOBS[event.cron];
    if (!workflow) throw new Error(`no job for cron "${event.cron}"`);
    ctx.waitUntil(dispatch(env, workflow));
  },
  // Nothing is served: the Worker only runs on its triggers.
  async fetch() {
    return new Response("feral-scheduler: starts the site's GitHub jobs on a timer.\n", { status: 404 });
  },
};
