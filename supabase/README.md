# Accounts and Leagues on Supabase

The Account page (sign in, sign up, password reset, delete account), the Leagues page and the trading
simulator's league session talk to one Supabase project:

- `migrations/20261206000000_leagues.sql`: the tables and the functions the pages call
  (`league_state`, `league_table`, `league_mine`, `league_profile`, `league_honours`, `league_extra`,
  `league_set_handle`, `league_create`, `league_join`, `league_leave`, `league_recode`, `league_expel`,
  `league_admin_ban`, `delete_account`). Row level security is on with no policies: the browser only
  reaches the data through these functions.
- `functions/league/`: the edge function that runs the day's session (start, bars, order, finish, replay)
  on a market generated from `LEAGUE_SECRET` and the day, so nobody can see it in advance.

Tested against Postgres (PGlite) for: promotion and relegation, today's scores hidden until you have
played, private leagues (create, join by code or link, expel, new code, close), the admin ban, account
deletion, and the anonymous role being refused the internal functions.

## Setting up a new project (once)

1. Create the project at supabase.com (your account; any region near New York or Europe).
2. **SQL Editor**: paste the whole migration file and run it.
3. **Authentication → URL Configuration**: Site URL `https://feralmarkets.com`; Redirect URLs
   `https://feralmarkets.com/account/` (add `http://localhost:5173/account/` to test locally).
   **Authentication → Sign In / Providers → Email**: enabled, "Confirm email" on, minimum password 8.
   Supabase's built-in mailer sends only a few emails an hour: for real use, set your own SMTP under
   **Authentication → Emails → SMTP settings**.
4. The edge function, with the Supabase CLI (`npm i -g supabase` or `scoop install supabase`):

   ```powershell
   supabase login
   supabase link --project-ref <your-project-ref>
   ```

   Make a random secret and store it in Supabase (it never goes in the repository):

   ```powershell
   $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); $v = [Convert]::ToBase64String($b); supabase secrets set "LEAGUE_SECRET=$v"; Remove-Variable v, b
   ```

   ```powershell
   supabase functions deploy league --no-verify-jwt
   ```

   `--no-verify-jwt` lets the browser's CORS preflight through; the function checks the player's token itself.
5. Point the pages at the project (the URL and the **publishable** key, both public by design;
   never the secret or service role key), then commit and deploy:

   ```powershell
   bun collector/supabase-config.ts https://<your-project-ref>.supabase.co sb_publishable_...
   ```

6. Make yourself an administrator once you have chosen your public name on the Leagues page (SQL Editor):

   ```sql
   update public.players set admin = true where lower(handle) = lower('your-name');
   ```

If `public/assets/js/session-gen.js` changes, run `bun collector/supabase-config.ts` (no arguments) to copy
it into the function and deploy the function again, so the server's market matches the page's.

## Notes

- Accounts made on the old project do not carry over: players sign up again.
- A session is scored when its last bar is out and the simulator or the Leagues page asks for the score;
  a session someone starts and never comes back to stays unscored.
- Points: the session's return minus the S&P 500's, from the first bar's close to the last.
