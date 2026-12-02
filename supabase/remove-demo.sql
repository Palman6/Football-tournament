-- =====================================================================
-- Deletes the demo data that seed-demo.sql added: every "Demo Cup"
-- edition with its categories, groups, squads, matches, awards and
-- news, then the demo teams and the demo players.
--
-- Kept: your own editions, teams, players and news, and the admin
-- logins. A demo team or demo player that you have put into one of
-- your own editions is kept as well.
--
-- Safe to run more than once. Pictures uploaded for demo records stay
-- in Storage > media; delete them there if you want the space back.
-- =====================================================================

-- News first: once its edition is gone, nothing marks it as demo news.
delete from public.news
where edition_id in (select id from public.editions where name = 'Demo Cup');

-- Takes the categories, groups, team entries, squads, matches, match events and awards with it.
delete from public.editions where name = 'Demo Cup';

delete from public.teams t
where t.bio = 'Demo team'
  and not exists (select 1 from public.team_entries e where e.team_id = t.id);

delete from public.players p
where p.bio = 'Demo player'
  and not exists (select 1 from public.squad_entries s where s.player_id = p.id);

-- The demo took over the public site when it was added. If one edition is left, show that one.
update public.editions set is_current = true
where (select count(*) from public.editions) = 1
  and not exists (select 1 from public.editions where is_current);

-- What is left in the database, so you can see it worked.
select
  (select count(*) from public.editions) as editions,
  (select count(*) from public.teams)    as teams,
  (select count(*) from public.players)  as players,
  (select count(*) from public.matches)  as matches,
  (select count(*) from public.news)     as news;
