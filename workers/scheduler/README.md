# feral-scheduler

A Cloudflare Worker that starts the site's GitHub Actions jobs on time. GitHub's own schedule skips or
delays frequent runs; Cloudflare's cron triggers fire reliably (free plan: up to five triggers).

| Trigger (UTC) | Starts |
|---|---|
| every 30 minutes | `collect.yml`: tiles, detail pages, crypto live figures |
| 10:00 daily | `calendar.yml`: calendar week pages |
| 05:15 daily | `deploy.yml`: rebuild and publish the site |
| 22:30 Monday to Friday | `reports.yml`: close note and FX analysis |

## Setting it up (once)

1. **A GitHub token that can only start workflows.** github.com → your picture → Settings →
   Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token:
   - Name `feral-scheduler`, expiration up to one year (note the date: make a new one before it).
   - Resource owner `feralxyz`; Repository access: **Only select repositories** → `feral`.
   - Permissions → Repository permissions → **Actions: Read and write**. Nothing else.
   - Generate, and copy the token (it is shown once). Do not paste it anywhere but step 3.
2. **Log in to Cloudflare** from the `feral` folder (opens the browser):

   ```powershell
   & "$env:USERPROFILE\.bun\bin\bun.exe" x wrangler@4 login
   ```

3. **Store the token in Cloudflare** (wrangler asks for it and hides what you paste):

   ```powershell
   cd workers\scheduler; & "$env:USERPROFILE\.bun\bin\bun.exe" x wrangler@4 secret put GITHUB_TOKEN
   ```

   If it asks whether to create the Worker `feral-scheduler`, answer yes.
4. **Deploy the Worker**:

   ```powershell
   & "$env:USERPROFILE\.bun\bin\bun.exe" x wrangler@4 deploy
   ```

5. Check it: Cloudflare dashboard → Workers & Pages → feral-scheduler → **Settings → Triggers** lists
   the four schedules. Within half an hour a "Collect data" run appears in GitHub's Actions tab with
   the event **workflow_dispatch**. Errors show under the Worker's **Logs**.

Once it runs, the `schedule:` blocks in the four workflows can be removed so jobs do not start twice.

## Changing a schedule

Edit `crons` in `wrangler.toml` and `JOBS` in `index.ts` together, then deploy again (step 4).
A new token (when the old one expires): step 3 again.
