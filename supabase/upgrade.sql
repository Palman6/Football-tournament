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

-- "1st leg" / "2nd leg" on matches, worked out when the same two teams meet twice in a stage.
create or replace view public.v_matches with (security_invoker = on) as
select
  m.*,
  c.edition_id, c.name as category_name, c.short_name as category_short,
  c.badge_color, c.half_length_minutes, c.break_minutes, c.sort_order as category_sort,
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
create or replace view public.v_match_options with (security_invoker = on) as
select vm.id,
  coalesce(to_char(vm.planned_kickoff_at at time zone public.tournament_tz(), 'DD Mon HH24:MI'), 'Date TBD') || '  ' ||
  vm.home_name || ' v ' || vm.away_name || ' (' || coalesce(vm.category_short, vm.category_name) || ')' as label,
  vm.category_id, vm.planned_kickoff_at
from public.v_matches vm;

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

-- Make the API notice the new columns straight away.
notify pgrst, 'reload schema';
