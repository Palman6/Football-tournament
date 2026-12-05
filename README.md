# Tournament Hub

A football tournament website: fixtures, live scores, standings, player stats, teams and news, with an admin panel for organisers. Built for a 3–4 day tournament on one ground, held every six months, with several categories (Open, Veterans 30+, Women).

**Stack:** Next.js 16 (App Router) on Vercel, Supabase (Postgres, Auth, Realtime, Storage), Tailwind CSS 4.

## How it works

The admin records **events** during a match (goals, own goals, penalties, cards). Everything else is calculated from them:

- the match score (a database trigger updates it after every event)
- group and overall standings (points, then goal difference, then goals scored)
- Golden Boot, assists and cards tables

Public pages update by themselves when a score changes, using Supabase Realtime.

Teams and players are permanent records. Each tournament is an **edition**; a team is entered into a category of an edition (a *team entry*), and players are registered to that entry (a *squad*). Age limits are checked when a player is added to a squad.

The admin panel works on one edition at a time, chosen in its header. Its lists show only that edition's teams and players; those of other editions stay out of the way until you add them to this one.

## 1. Set up Supabase

1. Open your Supabase project and go to **SQL Editor**.
2. Paste the whole of `supabase/schema.sql` and click **Run**.
   (Already set up from an older version of the code? Run `supabase/upgrade.sql` instead. It only adds what is missing.)
3. Optional, for testing: run `supabase/seed-demo.sql`, once. It creates a "Demo Cup" starting today, with teams, squads, a full schedule and one live match, and shows it on the public site. To delete the demo data again, run `supabase/remove-demo.sql`; your own editions, teams and players are kept.
4. Create your admin login: **Authentication → Users → Add user**, with an email and password. Copy the new user's ID.
5. Back in the SQL Editor, make that user an admin:
   ```sql
   insert into public.admins (user_id) values ('paste-the-user-id-here');
   ```
6. Recommended: in the Authentication settings, turn off **Allow new users to sign up**. Data is already protected (only users in `admins` can change anything), but this stops strangers creating accounts.

Repeat steps 4–5 for every volunteer who will update scores.

## 2. Run it on your computer

You need Node.js (LTS) and Git.

```bash
npm install
cp .env.example .env.local     # then fill in your Supabase URL and public key
npm run dev
```

Open http://localhost:3000 for the public site and http://localhost:3000/admin for the admin panel.

The two values are in your Supabase project's API settings: the **Project URL** and the **anon / publishable** key. Never use the `service_role` or secret key here.

## 3. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, **Add New → Project**, and import the repository.
3. Under **Environment Variables**, add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and (optionally) `NEXT_PUBLIC_SITE_NAME`.
4. Click **Deploy**. Every later `git push` deploys automatically.

If you change an environment variable later, redeploy, because these values are built into the site.

## 4. Keep it alive between tournaments (recommended)

Free Supabase projects pause after about a week with little activity. The included workflow `.github/workflows/keep-alive-and-backup.yml` queries the database daily and takes a weekly backup.

In GitHub, go to **Settings → Secrets and variables → Actions** and add:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | Your project URL |
| `SUPABASE_ANON_KEY` | Your public key |
| `SUPABASE_DB_URL` | The database connection string (Supabase **Connect** button, *Session pooler*), with your database password filled in |

Backups appear under **Actions → Keep alive and backup → (a run) → Artifacts** and are kept for 90 days. You can also run the workflow by hand from the Actions tab.

## Preparing a new edition

Do these in order in the admin panel (the dashboard shows a checklist):

1. **Editions**: create it, tick *Show this edition on the public site*.
2. **Categories**: Open, Veterans 30+ (minimum age 30), Women. Set minutes per half and a colour for each.
3. **Groups**: e.g. A and B for Open. Skip groups for a single league table.
4. **Teams**: add each team and choose its category and group. For a team that played in an earlier edition, choose *Existing team* in the same form instead of creating it again; it keeps its name and logo.
5. Open a team to add its players with shirt numbers. New players can be created right there. A returning player is picked under *Existing player*, after ticking *Also list players from other editions*.
6. **Matches**: create the schedule. The kick-off date can be left empty; the match is then shown as "TBD" until you set one.
7. **Knockouts**: on the Schedule page, press **Generate … knockouts** for a category. Choose the first round (final only, semi-finals, quarter-finals or round of 16) and whether to add a third-place match. Every match down to the final is created, without dates, with the placeholders below already filled in. You can also add knockout matches by hand under Matches: leave the teams empty and fill the placeholders instead.

### Knockout placeholders

| Placeholder | Means |
|---|---|
| `A1`, `B2` | 1st in Group A, 2nd in Group B |
| `P1`, `P2` | 1st and 2nd in the whole category (no groups) |
| `W:SF1` | Winner of the match with code `SF1` |
| `L:SF1` | Loser of `SF1` (for a third-place match) |

The bracket fills itself in. When a knockout match ends, its winner goes into the next round. Group places are filled once every team in each group has played every other and no group match is left to play. If a place is still waiting (the groups were not a full round-robin, say), press **Update bracket** on the Schedule page.

Only empty places are filled, so a team you choose by hand is never replaced. If you correct a result after its winner has already moved on, change the team in the next match yourself.

## On match day

Open **Schedule** on your phone.

- **Live control** for each match: Kick off, Goal and Card buttons for each team, Half-time, Start second half, Full-time. The minute is filled in from the match clock. Mistakes can be removed from the events list or fixed under *Fix the match status*.
- **Push back**: if a match starts late, move it and every later match that day by a number of minutes. The public site shows the new times, with the old time crossed out.
- A warning appears if a team has back-to-back matches.

Do a full dry run at the ground before each tournament, on the ground's mobile network, with the demo data or a test edition.

## Project structure

```
supabase/schema.sql          tables, triggers, views, admin functions, security rules
supabase/upgrade.sql         brings a database set up earlier up to date; safe to run again
supabase/seed-demo.sql       optional demo data
supabase/remove-demo.sql     deletes the demo data again
src/app/(public)/            public pages: home, matches, standings, stats, teams, players, news
src/app/admin/               login, dashboard, schedule, live control, and edit pages
src/lib/admin/resources.ts   which tables and fields the admin panel can edit
src/components/              shared UI (scoreboard, match rows, standings table, admin tools)
src/proxy.ts                 keeps signed-out visitors out of /admin
```

To add a field to an admin form: add the column in Supabase, then add it to the matching entry in `src/lib/admin/resources.ts`.

## Time zone

All times are shown in Bhutan Time. To change it, edit `TZ`/`TZ_OFFSET` in `src/lib/format.ts` and `tournament_tz()` in the schema.
