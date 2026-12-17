-- =====================================================================
-- Brings an existing database up to date with supabase/schema.sql.
-- Run it in the Supabase SQL Editor after updating the code.
-- It only adds what is missing, so it is safe to run more than once.
-- (A brand-new database only needs schema.sql.)
-- =====================================================================

-- Tournament logo and background image, uploaded under Editions in the admin.
alter table public.editions add column if not exists logo_url text;
alter table public.editions add column if not exists background_url text;

-- Uploads are capped at 500 KB and images only, to stay inside the free plan's storage.
update storage.buckets
set file_size_limit = 512000,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml']
where id = 'media';

-- A match can have its own length (minutes per half), instead of its category's.
alter table public.matches add column if not exists half_minutes int;
alter table public.matches drop constraint if exists matches_half_minutes_check;
alter table public.matches add constraint matches_half_minutes_check check (half_minutes between 1 and 90);

-- The views that list matches are made again from scratch: a new column on matches lands in the middle
-- of them, which "create or replace" does not allow. Nothing is stored in a view, so no data is lost.
drop view if exists public.v_match_options;
drop view if exists public.v_matches;

-- "1st leg" / "2nd leg" on matches, worked out when the same two teams meet twice in a stage.
create view public.v_matches with (security_invoker = on) as
select
  m.*,
  c.edition_id, c.name as category_name, c.short_name as category_short,
  c.badge_color, coalesce(m.half_minutes, c.half_length_minutes) as half_length_minutes, c.break_minutes, c.sort_order as category_sort,
  g.code as group_code, g.name as group_name,
  ht.id as home_team_id, coalesce(ht.name, m.home_placeholder, 'TBD') as home_name,
  ht.short_name as home_short, ht.logo_url as home_logo,
  awt.id as away_team_id, coalesce(awt.name, m.away_placeholder, 'TBD') as away_name,
  awt.short_name as away_short, awt.logo_url as away_logo,
  (m.planned_kickoff_at at time zone public.tournament_tz())::date as match_day,
  -- When the same two teams meet more than once in a stage of a category: 1 for the earlier match, 2 for the next.
  -- Empty when they meet only once.
  case when m.home_entry_id is not null and m.away_entry_id is not null and count(*) over pair > 1
       then (row_number() over (pair order by m.planned_kickoff_at, m.created_at))::int end as leg
from public.matches m
join public.categories c on c.id = m.category_id
left join public.groups g on g.id = m.group_id
left join public.team_entries hte on hte.id = m.home_entry_id
left join public.teams ht on ht.id = hte.team_id
left join public.team_entries ate on ate.id = m.away_entry_id
left join public.teams awt on awt.id = ate.team_id
window pair as (partition by m.category_id, m.stage,
  least(m.home_entry_id, m.away_entry_id), greatest(m.home_entry_id, m.away_entry_id));

-- A match can be saved without a date: it is shown as "TBD" until one is set.
alter table public.matches alter column planned_kickoff_at drop not null;
create view public.v_match_options with (security_invoker = on) as
select vm.id,
  coalesce(to_char(vm.planned_kickoff_at at time zone public.tournament_tz(), 'DD Mon HH24:MI'), 'Date TBD') || '  ' ||
  vm.home_name || ' v ' || vm.away_name || ' (' || coalesce(vm.category_short, vm.category_name) || ')' as label,
  vm.category_id, vm.planned_kickoff_at
from public.v_matches vm;
grant select on public.v_matches, public.v_match_options to anon, authenticated;

-- Knockouts: a button that creates them, and a bracket that fills itself in as matches end.
-- True once every team in each group has played every other team in it (the whole category counts as
-- one group when it has none), and no group match is still waiting to be played.
create or replace function public.group_stage_complete(p_category uuid) returns boolean
language sql stable set search_path = public as $$
  with grp as (
    select coalesce(te.group_id::text, 'none') as g, count(*) as n
    from public.team_entries te where te.category_id = p_category group by 1
  ), played as (
    select coalesce(h.group_id::text, 'none') as g,
           count(distinct (least(m.home_entry_id, m.away_entry_id), greatest(m.home_entry_id, m.away_entry_id))) as pairs
    from public.matches m
    join public.team_entries h on h.id = m.home_entry_id
    join public.team_entries a on a.id = m.away_entry_id
    where m.category_id = p_category and m.stage = 'group' and m.status = 'finished'
      and h.group_id is not distinct from a.group_id
    group by 1
  )
  select not exists (select 1 from public.matches where category_id = p_category and stage = 'group'
                     and status not in ('finished','postponed'))
     and not exists (select 1 from grp left join played using (g)
                     where grp.n > 1 and coalesce(played.pairs, 0) < grp.n * (grp.n - 1) / 2);
$$;

-- Fill in knockout matches whose teams can now be decided. Returns how many slots were filled.
-- p_strict: places that come from the group tables ("A1", "P2") are only filled once the group stage is
-- truly complete. The database uses this when it fills the bracket by itself, so a group whose later
-- fixtures have not been entered yet is not decided early.
create or replace function public.resolve_bracket(p_category uuid, p_strict boolean) returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_entry uuid; v_count int := 0; v_groups_done boolean;
begin
  v_groups_done := not p_strict or public.group_stage_complete(p_category);
  for r in select * from public.matches
           where category_id = p_category and stage <> 'group' and status in ('scheduled','delayed')
           order by planned_kickoff_at, created_at loop
    if r.home_entry_id is null and r.home_placeholder is not null
       and (v_groups_done or upper(trim(r.home_placeholder)) ~ '^[WL]:') then
      v_entry := public.resolve_slot(p_category, r.home_placeholder);
      if v_entry is not null then
        update public.matches set home_entry_id = v_entry where id = r.id;
        v_count := v_count + 1;
      end if;
    end if;
    if r.away_entry_id is null and r.away_placeholder is not null
       and (v_groups_done or upper(trim(r.away_placeholder)) ~ '^[WL]:') then
      v_entry := public.resolve_slot(p_category, r.away_placeholder);
      if v_entry is not null then
        update public.matches set away_entry_id = v_entry where id = r.id;
        v_count := v_count + 1;
      end if;
    end if;
  end loop;
  return v_count;
end $$;

-- The "Update bracket" button in the admin: the same, on request, for an admin.
create or replace function public.resolve_placeholders(p_category uuid) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only admins can update the bracket.'; end if;
  return public.resolve_bracket(p_category, false);
end $$;

-- The bracket fills itself in: whenever a match ends (or a finished match's score or penalties are
-- corrected), the knockout places that can now be decided get their teams.
create or replace function public.matches_auto_bracket() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.resolve_bracket(new.category_id, true);
  return null;
end $$;

drop trigger if exists matches_auto_bracket on public.matches;
create trigger matches_auto_bracket
after update of status, home_score, away_score, home_penalties, away_penalties on public.matches
for each row when (new.status = 'finished')
execute function public.matches_auto_bracket();

-- Create a category's knockout matches, from a first round of p_teams teams down to the final.
-- They are created without a date ("TBD"), with placeholders that are filled in as results come in.
--   Twice as many places as groups: winners meet the runners-up of the neighbouring group (A1 v B2, B1 v A2).
--   As many places as groups:       group winners only (A1 v B1).
--   Anything else:                  seeded from the overall table (P1 v P4, P2 v P3).
-- Returns how many matches were created.
create or replace function public.generate_knockouts(p_category uuid, p_teams int, p_third_place boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_groups text[]; v_g int; v_entries int;
  v_slots text[] := '{}';          -- the first round's placeholders, in bracket order
  v_seeds int[] := array[1, 2]; v_next int[];
  v_size int := p_teams; v_stage public.match_stage; v_prefix text; v_prev text;
  v_count int := 0; s int; i int;
begin
  if not public.is_admin() then raise exception 'Only admins can create the knockout matches.'; end if;
  if p_teams is null or p_teams not in (2, 4, 8, 16) then
    raise exception 'The first knockout round must have 2, 4, 8 or 16 teams.';
  end if;
  if exists (select 1 from public.matches where category_id = p_category and stage <> 'group') then
    raise exception 'This category already has knockout matches. To create them again, delete them under Matches first.';
  end if;
  select count(*) into v_entries from public.team_entries where category_id = p_category;
  if v_entries < p_teams then
    raise exception 'Only % teams are entered in this category, so % cannot go through.', v_entries, p_teams;
  end if;

  select coalesce(array_agg(upper(g.code) order by g.code), '{}') into v_groups
  from public.groups g
  where g.category_id = p_category and exists (select 1 from public.team_entries te where te.group_id = g.id);
  v_g := coalesce(array_length(v_groups, 1), 0);
  -- A group letter that is not plain letters can't be used in a placeholder like "A1": seed from the overall table.
  if exists (select 1 from unnest(v_groups) c where c !~ '^[A-Z]+$') then v_g := 0; end if;

  if v_g >= 2 and v_g * 2 = p_teams then
    for i in 1 .. v_g by 2 loop v_slots := v_slots || (v_groups[i] || '1') || (v_groups[i + 1] || '2'); end loop;
    for i in 1 .. v_g by 2 loop v_slots := v_slots || (v_groups[i + 1] || '1') || (v_groups[i] || '2'); end loop;
  elsif v_g >= 2 and v_g = p_teams then
    for i in 1 .. v_g loop v_slots := v_slots || (v_groups[i] || '1'); end loop;
  else
    -- 1 v 4, 2 v 3 (and 1 v 8, 4 v 5, 2 v 7, 3 v 6 ...), so the top two can only meet in the final.
    while array_length(v_seeds, 1) < p_teams loop
      v_next := '{}';
      foreach s in array v_seeds loop v_next := v_next || s || (array_length(v_seeds, 1) * 2 + 1 - s); end loop;
      v_seeds := v_next;
    end loop;
    foreach s in array v_seeds loop v_slots := v_slots || ('P' || s); end loop;
  end if;

  while v_size >= 2 loop
    v_stage := case v_size when 16 then 'round_of_16' when 8 then 'quarter_final' when 4 then 'semi_final' else 'final' end;
    v_prefix := case v_size when 16 then 'R16-' when 8 then 'QF' when 4 then 'SF' else 'F' end;
    for i in 1 .. v_size / 2 loop
      -- clock_timestamp: each match gets a later created_at than the one before, which keeps them in bracket order.
      insert into public.matches (category_id, stage, code, home_placeholder, away_placeholder, created_at)
      values (p_category, v_stage, case when v_size = 2 then 'F' else v_prefix || i end,
        case when v_prev is null then v_slots[2 * i - 1] else 'W:' || v_prev || (2 * i - 1) end,
        case when v_prev is null then v_slots[2 * i]     else 'W:' || v_prev || (2 * i) end,
        clock_timestamp());
      v_count := v_count + 1;
    end loop;
    if v_size = 4 and p_third_place then
      insert into public.matches (category_id, stage, code, home_placeholder, away_placeholder, created_at)
      values (p_category, 'third_place', '3RD', 'L:SF1', 'L:SF2', clock_timestamp());
      v_count := v_count + 1;
    end if;
    v_prev := v_prefix;
    v_size := v_size / 2;
  end loop;

  -- If the groups are already finished, the teams go straight in.
  perform public.resolve_bracket(p_category, true);
  return v_count;
end $$;

revoke execute on function public.resolve_bracket(uuid, boolean), public.matches_auto_bracket() from public, anon, authenticated;
revoke execute on function public.generate_knockouts(uuid, int, boolean) from public, anon;
grant execute on function public.generate_knockouts(uuid, int, boolean) to authenticated;

-- Direct knockout, with no group stage: the teams go into the bracket in the order given (the draw).
-- With a number of teams that is not 2, 4, 8 or 16, the first teams in the order skip the first round.
--   5 teams: 4th v 5th play a quarter-final; 1st meets its winner, and 2nd v 3rd, in the semi-finals.
-- Matches are created without a date ("TBD"). Returns how many matches were created.
create or replace function public.generate_direct_knockouts(p_category uuid, p_entries uuid[], p_third_place boolean default false)
returns int
language plpgsql security definer set search_path = public as $$
declare
  n int := coalesce(array_length(p_entries, 1), 0);
  v_size int := 2; v_seeds int[] := array[1, 2]; v_next int[]; s int; i int;
  -- One pair per place in the round being built: the team that is in it, or the code of the match whose winner will be.
  v_team uuid[] := '{}'; v_code text[] := '{}'; v_nteam uuid[]; v_ncode text[];
  ht uuid; hc text; at uuid; ac text;
  v_stage public.match_stage; v_prefix text; c text; v_count int := 0;
begin
  if not public.is_admin() then raise exception 'Only admins can create the knockout matches.'; end if;
  if n < 2 or n > 16 then raise exception 'A direct knockout needs 2 to 16 teams.'; end if;
  if (select count(distinct e) from unnest(p_entries) e) <> n then raise exception 'A team is listed twice.'; end if;
  if exists (select 1 from unnest(p_entries) e
             where not exists (select 1 from public.team_entries te where te.id = e and te.category_id = p_category)) then
    raise exception 'Every team must be entered in this category.';
  end if;
  if exists (select 1 from public.matches where category_id = p_category and stage <> 'group') then
    raise exception 'This category already has knockout matches. To create them again, delete them under Matches first.';
  end if;
  if p_third_place and n < 4 then raise exception 'A third-place match needs at least 4 teams.'; end if;

  while v_size < n loop v_size := v_size * 2; end loop;
  -- Bracket order: 1 v 8, 4 v 5, 2 v 7, 3 v 6. A number above n is an empty place, so its opponent goes straight through.
  while array_length(v_seeds, 1) < v_size loop
    v_next := '{}';
    foreach s in array v_seeds loop v_next := v_next || s || (array_length(v_seeds, 1) * 2 + 1 - s); end loop;
    v_seeds := v_next;
  end loop;
  foreach s in array v_seeds loop
    v_team := array_append(v_team, case when s <= n then p_entries[s] end);
    v_code := array_append(v_code, null::text);
  end loop;

  while v_size >= 2 loop
    v_stage := case v_size when 16 then 'round_of_16' when 8 then 'quarter_final' when 4 then 'semi_final' else 'final' end;
    v_prefix := case v_size when 16 then 'R16-' when 8 then 'QF' when 4 then 'SF' else 'F' end;
    v_nteam := '{}'; v_ncode := '{}';
    for i in 1 .. v_size / 2 loop
      ht := v_team[2 * i - 1]; hc := v_code[2 * i - 1]; at := v_team[2 * i]; ac := v_code[2 * i];
      if ht is null and hc is null then          -- nobody on this side: the other goes through without playing
        v_nteam := array_append(v_nteam, at); v_ncode := array_append(v_ncode, ac);
      elsif at is null and ac is null then
        v_nteam := array_append(v_nteam, ht); v_ncode := array_append(v_ncode, hc);
      else
        c := case when v_size = 2 then 'F' else v_prefix || i end;
        -- clock_timestamp: each match gets a later created_at than the one before, which keeps them in bracket order.
        insert into public.matches (category_id, stage, code, home_entry_id, away_entry_id, home_placeholder, away_placeholder, created_at)
        values (p_category, v_stage, c, ht, at, 'W:' || hc, 'W:' || ac, clock_timestamp());
        v_count := v_count + 1;
        v_nteam := array_append(v_nteam, null::uuid); v_ncode := array_append(v_ncode, c);
      end if;
    end loop;
    if v_size = 4 and p_third_place then
      insert into public.matches (category_id, stage, code, home_placeholder, away_placeholder, created_at)
      values (p_category, 'third_place', '3RD', 'L:SF1', 'L:SF2', clock_timestamp());
      v_count := v_count + 1;
    end if;
    v_team := v_nteam; v_code := v_ncode;
    v_size := v_size / 2;
  end loop;
  return v_count;
end $$;

revoke execute on function public.generate_direct_knockouts(uuid, uuid[], boolean) from public, anon;
grant execute on function public.generate_direct_knockouts(uuid, uuid[], boolean) to authenticated;

-- More player positions (centre back, left wing forward ...), besides the four general ones.
alter table public.players drop constraint if exists players_position_check;
alter table public.players add constraint players_position_check
  check (position in ('GK','DF','CB','LB','RB','MF','DMF','CMF','LMF','RMF','AMF','FW','LWF','RWF','SS','CF'));

-- Awards that make themselves: when a category's final ends, Champions and Runners-up are set from it,
-- the category's top scorer becomes Top Scorer, and the goalkeeper with the most clean sheets Best Goalkeeper.
-- "auto" marks an award the database made and nobody has edited since. Only those are updated again
-- (when the final's result is corrected); an award an admin has created or edited is never touched.
alter table public.awards add column if not exists auto boolean not null default false;
-- An award can be shared (two top scorers): one row per player, so the same title may repeat for different players.
alter table public.awards drop constraint if exists awards_category_id_title_key;
alter table public.awards drop constraint if exists awards_category_title_player_key;
alter table public.awards add constraint awards_category_title_player_key
  unique nulls not distinct (category_id, title, player_id);

create or replace function public.awards_mark_edited() returns trigger
language plpgsql as $$
begin
  -- Depth 1: changed directly, by an admin. Deeper: changed by auto_awards, from the trigger on matches.
  if pg_trigger_depth() = 1 then new.auto := false; end if;
  return new;
end $$;

drop trigger if exists awards_mark_edited on public.awards;
create trigger awards_mark_edited before update on public.awards
for each row execute function public.awards_mark_edited();

create or replace function public.auto_awards(p_category uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_final uuid; v_winner uuid; v_loser uuid;
begin
  -- Only with exactly one final, finished, with a winner.
  if (select count(*) from public.matches where category_id = p_category and stage = 'final') <> 1 then return; end if;
  select id into v_final from public.matches where category_id = p_category and stage = 'final' and status = 'finished';
  if v_final is null then return; end if;
  v_winner := public.match_winner(v_final, false);
  v_loser  := public.match_winner(v_final, true);
  if v_winner is null then return; end if;

  insert into public.awards (category_id, title, team_entry_id, auto)
  select p_category, a.title, a.entry, true
  from (
    select 'Champions' as title, v_winner as entry
    union all
    select 'Runners-up', v_loser where v_loser is not null
  ) a
  on conflict (category_id, title, player_id) do update
    set team_entry_id = excluded.team_entry_id
    where public.awards.auto;

  -- Top Scorer: most goals in the category; level on goals, the one with fewer penalties. Players still
  -- level after that share the award, one row each. Left alone once an admin has created or edited one.
  if not exists (select 1 from public.awards where category_id = p_category and title = 'Top Scorer' and not auto) then
    delete from public.awards where category_id = p_category and title = 'Top Scorer' and auto;
    insert into public.awards (category_id, title, team_entry_id, player_id, note, auto)
    select p_category, 'Top Scorer', s.team_entry_id, s.player_id,
           s.goals || case when s.goals = 1 then ' goal' else ' goals' end, true
    from (select *, rank() over (order by goals desc, penalties) as place
          from public.v_top_scorers where category_id = p_category) s
    where s.place = 1
    on conflict (category_id, title, player_id) do nothing;
  end if;
  -- Best Goalkeeper: the goalkeeper of the team with the most clean sheets in the category's finished
  -- matches; level on those, the team that let in fewer goals. Teams still level share the award.
  -- A squad with several goalkeepers: the one with the lowest shirt number. No goalkeeper in the squad: no award.
  if not exists (select 1 from public.awards where category_id = p_category and title = 'Best Goalkeeper' and not auto) then
    delete from public.awards where category_id = p_category and title = 'Best Goalkeeper' and auto;
    insert into public.awards (category_id, title, team_entry_id, player_id, note, auto)
    with sides as (
      select home_entry_id as entry, away_score as conceded from public.matches
      where category_id = p_category and status = 'finished' and home_entry_id is not null
      union all
      select away_entry_id, home_score from public.matches
      where category_id = p_category and status = 'finished' and away_entry_id is not null
    ), teams as (
      select entry, count(*) filter (where conceded = 0) as clean,
             rank() over (order by count(*) filter (where conceded = 0) desc, sum(conceded)) as place
      from sides group by entry
    ), keepers as (
      select t.entry, t.clean, se.player_id,
             rank() over (partition by t.entry order by se.jersey_no nulls last) as pick
      from teams t
      join public.squad_entries se on se.team_entry_id = t.entry
      join public.players p on p.id = se.player_id
      where t.place = 1 and t.clean > 0 and p.position = 'GK'
    )
    select p_category, 'Best Goalkeeper', k.entry, k.player_id,
           k.clean || case when k.clean = 1 then ' clean sheet' else ' clean sheets' end, true
    from keepers k where k.pick = 1
    on conflict (category_id, title, player_id) do nothing;
  end if;
end $$;

-- Whenever a match ends (or a finished match's score or penalties are corrected): the knockout places
-- that can now be decided get their teams, and a final sets the awards.
create or replace function public.matches_auto_bracket() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.resolve_bracket(new.category_id, true);
  if new.stage = 'final' then perform public.auto_awards(new.category_id); end if;
  return null;
end $$;

revoke execute on function public.auto_awards(uuid), public.awards_mark_edited() from public, anon, authenticated;

-- Make the API notice the new columns straight away.
notify pgrst, 'reload schema';
