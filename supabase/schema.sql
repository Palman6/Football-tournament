-- =====================================================================
-- Football Tournament Hub: database schema
-- Paste this whole file into Supabase > SQL Editor and click "Run".
-- Safe to run once on a fresh project.
-- =====================================================================

create extension if not exists pgcrypto;

-- Tournament time zone (Bhutan Time, UTC+6). Change here if needed.
create or replace function public.tournament_tz() returns text
language sql immutable as $$ select 'Asia/Thimphu'::text $$;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.match_status as enum ('scheduled','delayed','live','half_time','finished','postponed');
create type public.match_stage  as enum ('group','round_of_16','quarter_final','semi_final','third_place','final');
create type public.event_type   as enum ('goal','penalty_goal','own_goal','yellow','red');
create type public.news_type    as enum ('announcement','match_report','result','team_news');
create type public.category_gender as enum ('open','men','women');

-- ---------------------------------------------------------------------
-- Admins: only users listed here can change data.
-- After creating your admin user in Authentication > Users, run:
--   insert into public.admins (user_id) values ('<the user id>');
-- ---------------------------------------------------------------------
create table public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------
create table public.editions (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,                 -- e.g. "Spring Cup 2027"
  logo_url   text,                          -- shown in the public header
  background_url text,                      -- photo shown faintly behind every page
  venue      text,
  start_date date,
  end_date   date,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index editions_one_current on public.editions (is_current) where is_current;

create table public.categories (
  id                  uuid primary key default gen_random_uuid(),
  edition_id          uuid not null references public.editions(id) on delete cascade,
  name                text not null,        -- "Open", "Veterans 30+", "Women"
  short_name          text,
  gender              public.category_gender not null default 'open',
  min_age             int,
  max_age             int,
  half_length_minutes int not null default 20,
  break_minutes       int not null default 5,
  badge_color         text not null default '#0E4D3B',
  sort_order          int not null default 0,
  created_at          timestamptz not null default now()
);

create table public.groups (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories(id) on delete cascade,
  code        text not null,                -- "A", "B"
  name        text,                         -- "Group A"
  unique (category_id, code)
);

-- Teams and players are permanent and reused across editions.
create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  short_name text,
  logo_url   text,
  home_town  text,
  founded    int,
  bio        text,
  created_at timestamptz not null default now()
);

create table public.players (
  id         uuid primary key default gen_random_uuid(),
  full_name  text not null,
  dob        date,
  -- The same codes as POSITION_LABEL in src/lib/format.ts.
  position   text constraint players_position_check check (position in ('GK','DF','CB','LB','RB','MF','DMF','CMF','LMF','RMF','AMF','FW','LWF','RWF','SS','CF')),
  photo_url  text,
  bio        text,
  created_at timestamptz not null default now()
);

-- A team taking part in one category of one edition.
create table public.team_entries (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  group_id    uuid references public.groups(id) on delete set null,
  coach       text,
  created_at  timestamptz not null default now(),
  unique (team_id, category_id)
);

-- A player registered in a team's squad for one category.
create table public.squad_entries (
  id            uuid primary key default gen_random_uuid(),
  team_entry_id uuid not null references public.team_entries(id) on delete cascade,
  player_id     uuid not null references public.players(id) on delete cascade,
  jersey_no     int,
  is_captain    boolean not null default false,
  unique (team_entry_id, player_id),
  unique (team_entry_id, jersey_no)
);

create table public.matches (
  id                     uuid primary key default gen_random_uuid(),
  category_id            uuid not null references public.categories(id) on delete cascade,
  group_id               uuid references public.groups(id) on delete set null,
  stage                  public.match_stage not null default 'group',
  code                   text,              -- short id for knockouts, e.g. "SF1"
  home_entry_id          uuid references public.team_entries(id) on delete set null,
  away_entry_id          uuid references public.team_entries(id) on delete set null,
  home_placeholder       text,              -- "A1", "B2", "P1", "W:SF1", "L:SF2"
  away_placeholder       text,
  planned_kickoff_at     timestamptz,       -- empty: date not decided yet, shown as "TBD"
  original_kickoff_at    timestamptz,       -- set when the schedule is shifted
  actual_kickoff_at      timestamptz,
  second_half_started_at timestamptz,
  finished_at            timestamptz,
  status                 public.match_status not null default 'scheduled',
  home_score             int not null default 0,
  away_score             int not null default 0,
  home_penalties         int,
  away_penalties         int,
  referee                text,
  notes                  text,
  created_at             timestamptz not null default now(),
  -- Minutes per half for this match only. Empty: the category's half_length_minutes.
  half_minutes           int constraint matches_half_minutes_check check (half_minutes between 1 and 90),
  unique (category_id, code),
  check (home_entry_id is null or away_entry_id is null or home_entry_id <> away_entry_id)
);
create index matches_kickoff_idx on public.matches (planned_kickoff_at);

-- Everything (scores, standings, stats) is derived from these events.
-- For an own goal, team_entry_id is the team of the player who scored it;
-- the goal counts for the other side.
create table public.match_events (
  id               uuid primary key default gen_random_uuid(),
  match_id         uuid not null references public.matches(id) on delete cascade,
  team_entry_id    uuid not null references public.team_entries(id) on delete cascade,
  player_id        uuid references public.players(id) on delete set null,
  assist_player_id uuid references public.players(id) on delete set null,
  type             public.event_type not null,
  minute           int,
  created_at       timestamptz not null default now()
);
create index match_events_match_idx on public.match_events (match_id);

create table public.news (
  id           uuid primary key default gen_random_uuid(),
  edition_id   uuid references public.editions(id) on delete set null,
  category_id  uuid references public.categories(id) on delete set null,
  team_id      uuid references public.teams(id) on delete set null,
  match_id     uuid references public.matches(id) on delete set null,
  type         public.news_type not null default 'announcement',
  title        text not null,
  summary      text,
  body         text,
  cover_url    text,
  is_published boolean not null default true,
  published_at timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create table public.news_photos (
  id         uuid primary key default gen_random_uuid(),
  news_id    uuid not null references public.news(id) on delete cascade,
  url        text not null,
  caption    text,
  sort_order int not null default 0
);

create table public.awards (
  id            uuid primary key default gen_random_uuid(),
  category_id   uuid not null references public.categories(id) on delete cascade,
  title         text not null default 'Player of the Tournament',
  player_id     uuid references public.players(id) on delete set null,
  team_entry_id uuid references public.team_entries(id) on delete set null,
  note          text,
  -- Made by the database after a final and not edited since (see auto_awards).
  auto          boolean not null default false,
  -- An award can be shared (two top scorers): one row per player, so a title may repeat for different players.
  constraint awards_category_title_player_key unique nulls not distinct (category_id, title, player_id)
);

-- ---------------------------------------------------------------------
-- Validation triggers
-- ---------------------------------------------------------------------

-- Squad: age limits of the category, and one team per player per category.
create or replace function public.check_squad_entry() returns trigger
language plpgsql as $$
declare
  v_min int; v_max int; v_ref date; v_cat uuid; v_cat_name text;
  v_dob date; v_age int; v_name text;
begin
  select c.min_age, c.max_age, coalesce(e.start_date, current_date), c.id, c.name
    into v_min, v_max, v_ref, v_cat, v_cat_name
  from public.team_entries te
  join public.categories c on c.id = te.category_id
  join public.editions e on e.id = c.edition_id
  where te.id = new.team_entry_id;

  select dob, full_name into v_dob, v_name from public.players where id = new.player_id;

  if exists (
    select 1 from public.squad_entries se
    join public.team_entries te on te.id = se.team_entry_id
    where se.player_id = new.player_id and te.category_id = v_cat and se.id <> new.id
  ) then
    raise exception '% is already registered with another team in %.', v_name, v_cat_name;
  end if;

  if v_dob is not null then
    v_age := date_part('year', age(v_ref, v_dob))::int;
    if v_min is not null and v_age < v_min then
      raise exception '% is % years old. % requires age % or above.', v_name, v_age, v_cat_name, v_min;
    end if;
    if v_max is not null and v_age > v_max then
      raise exception '% is % years old. % allows age % or below.', v_name, v_age, v_cat_name, v_max;
    end if;
  end if;
  return new;
end $$;

create trigger squad_entries_check before insert or update on public.squad_entries
for each row execute function public.check_squad_entry();

-- Matches: both teams must belong to the match's category.
create or replace function public.check_match_teams() returns trigger
language plpgsql as $$
begin
  if new.home_entry_id is not null and not exists
     (select 1 from public.team_entries where id = new.home_entry_id and category_id = new.category_id) then
    raise exception 'The home team is not entered in this category.';
  end if;
  if new.away_entry_id is not null and not exists
     (select 1 from public.team_entries where id = new.away_entry_id and category_id = new.category_id) then
    raise exception 'The away team is not entered in this category.';
  end if;
  return new;
end $$;

create trigger matches_check_teams before insert or update on public.matches
for each row execute function public.check_match_teams();

-- Events: the team must be playing in that match.
create or replace function public.check_match_event() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from public.matches m where m.id = new.match_id
                 and new.team_entry_id in (m.home_entry_id, m.away_entry_id)) then
    raise exception 'That team is not playing in this match.';
  end if;
  return new;
end $$;

create trigger match_events_check before insert or update on public.match_events
for each row execute function public.check_match_event();

-- Keep the cached score on matches in sync with goal events.
create or replace function public.recompute_match_score(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match;
  if not found then return; end if;
  update public.matches set
    home_score = (select count(*) from public.match_events e where e.match_id = p_match and (
                   (e.type in ('goal','penalty_goal') and e.team_entry_id = m.home_entry_id) or
                   (e.type = 'own_goal' and e.team_entry_id = m.away_entry_id))),
    away_score = (select count(*) from public.match_events e where e.match_id = p_match and (
                   (e.type in ('goal','penalty_goal') and e.team_entry_id = m.away_entry_id) or
                   (e.type = 'own_goal' and e.team_entry_id = m.home_entry_id)))
  where id = p_match;
end $$;

create or replace function public.match_events_score_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform public.recompute_match_score(old.match_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform public.recompute_match_score(new.match_id); end if;
  return null;
end $$;

create trigger match_events_score after insert or update or delete on public.match_events
for each row execute function public.match_events_score_trigger();

-- ---------------------------------------------------------------------
-- Read views (security_invoker: they follow the same access rules as tables)
-- ---------------------------------------------------------------------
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

create view public.v_match_events with (security_invoker = on) as
select
  e.*,
  p.full_name as player_name,
  ap.full_name as assist_name,
  se.jersey_no
from public.match_events e
left join public.players p on p.id = e.player_id
left join public.players ap on ap.id = e.assist_player_id
left join public.squad_entries se on se.team_entry_id = e.team_entry_id and se.player_id = e.player_id;

create view public.v_entries with (security_invoker = on) as
select
  te.id, te.team_id, te.category_id, te.group_id, te.coach,
  t.name, t.short_name, t.logo_url,
  c.edition_id, c.name as category_name, c.short_name as category_short, c.badge_color, c.sort_order as category_sort,
  g.code as group_code, g.name as group_name
from public.team_entries te
join public.teams t on t.id = te.team_id
join public.categories c on c.id = te.category_id
left join public.groups g on g.id = te.group_id;

create view public.v_squads with (security_invoker = on) as
select
  se.id, se.team_entry_id, se.player_id, se.jersey_no, se.is_captain,
  p.full_name, p.position, p.photo_url, p.dob,
  te.team_id, te.category_id
from public.squad_entries se
join public.players p on p.id = se.player_id
join public.team_entries te on te.id = se.team_entry_id;

-- Group standings, computed from finished group-stage matches.
-- Ranking: points, goal difference, goals scored, then name.
create view public.v_standings with (security_invoker = on) as
with results as (
  select home_entry_id as entry_id, home_score as gf, away_score as ga
  from public.matches
  where stage = 'group' and status = 'finished' and home_entry_id is not null and away_entry_id is not null
  union all
  select away_entry_id, away_score, home_score
  from public.matches
  where stage = 'group' and status = 'finished' and home_entry_id is not null and away_entry_id is not null
),
agg as (
  select
    te.id as entry_id, te.team_id, te.category_id, te.group_id,
    count(r.entry_id)::int                        as played,
    (count(*) filter (where r.gf > r.ga))::int    as won,
    (count(*) filter (where r.gf = r.ga))::int    as drawn,
    (count(*) filter (where r.gf < r.ga))::int    as lost,
    coalesce(sum(r.gf), 0)::int                   as goals_for,
    coalesce(sum(r.ga), 0)::int                   as goals_against
  from public.team_entries te
  left join results r on r.entry_id = te.id
  group by te.id
)
select
  a.*,
  (a.goals_for - a.goals_against) as goal_diff,
  (a.won * 3 + a.drawn)           as points,
  t.name, t.short_name, t.logo_url,
  g.code as group_code, g.name as group_name,
  row_number() over (partition by a.category_id, a.group_id
    order by (a.won * 3 + a.drawn) desc, (a.goals_for - a.goals_against) desc, a.goals_for desc, t.name)::int as position,
  row_number() over (partition by a.category_id
    order by (a.won * 3 + a.drawn) desc, (a.goals_for - a.goals_against) desc, a.goals_for desc, t.name)::int as overall_position
from agg a
join public.teams t on t.id = a.team_id
left join public.groups g on g.id = a.group_id;

create view public.v_top_scorers with (security_invoker = on) as
select
  m.category_id, e.player_id, e.team_entry_id,
  p.full_name, p.photo_url, t.id as team_id, t.name as team_name, t.logo_url,
  (count(*) filter (where e.type in ('goal','penalty_goal')))::int as goals,
  (count(*) filter (where e.type = 'penalty_goal'))::int           as penalties
from public.match_events e
join public.matches m on m.id = e.match_id
join public.players p on p.id = e.player_id
join public.team_entries te on te.id = e.team_entry_id
join public.teams t on t.id = te.team_id
where e.type in ('goal','penalty_goal')
group by m.category_id, e.player_id, e.team_entry_id, p.full_name, p.photo_url, t.id, t.name, t.logo_url;

create view public.v_top_assists with (security_invoker = on) as
select
  m.category_id, e.assist_player_id as player_id, e.team_entry_id,
  p.full_name, p.photo_url, t.id as team_id, t.name as team_name, t.logo_url,
  count(*)::int as assists
from public.match_events e
join public.matches m on m.id = e.match_id
join public.players p on p.id = e.assist_player_id
join public.team_entries te on te.id = e.team_entry_id
join public.teams t on t.id = te.team_id
where e.type in ('goal','penalty_goal') and e.assist_player_id is not null
group by m.category_id, e.assist_player_id, e.team_entry_id, p.full_name, p.photo_url, t.id, t.name, t.logo_url;

create view public.v_discipline with (security_invoker = on) as
select
  m.category_id, e.player_id, e.team_entry_id,
  p.full_name, p.photo_url, t.id as team_id, t.name as team_name, t.logo_url,
  (count(*) filter (where e.type = 'yellow'))::int as yellows,
  (count(*) filter (where e.type = 'red'))::int    as reds
from public.match_events e
join public.matches m on m.id = e.match_id
join public.players p on p.id = e.player_id
join public.team_entries te on te.id = e.team_entry_id
join public.teams t on t.id = te.team_id
where e.type in ('yellow','red')
group by m.category_id, e.player_id, e.team_entry_id, p.full_name, p.photo_url, t.id, t.name, t.logo_url;

-- Rest-time check: each team's next match on the same day.
create view public.v_team_schedule_gaps with (security_invoker = on) as
with tm as (
  select id as match_id, planned_kickoff_at, home_entry_id as entry_id from public.matches
  where home_entry_id is not null and status not in ('finished','postponed')
  union all
  select id, planned_kickoff_at, away_entry_id from public.matches
  where away_entry_id is not null and status not in ('finished','postponed')
),
ordered as (
  select tm.*,
    lead(match_id) over w as next_match_id,
    lead(planned_kickoff_at) over w as next_kickoff_at
  from tm window w as (partition by entry_id order by planned_kickoff_at)
)
select
  o.entry_id, t.name as team_name, te.category_id,
  o.match_id, o.planned_kickoff_at, o.next_match_id, o.next_kickoff_at,
  (extract(epoch from (o.next_kickoff_at - o.planned_kickoff_at)) / 60)::int as gap_minutes,
  (select count(*) from public.matches x
    where x.planned_kickoff_at > o.planned_kickoff_at and x.planned_kickoff_at < o.next_kickoff_at
      and x.status <> 'postponed')::int as matches_between
from ordered o
join public.team_entries te on te.id = o.entry_id
join public.teams t on t.id = te.team_id
where o.next_match_id is not null
  and (o.next_kickoff_at at time zone public.tournament_tz())::date
    = (o.planned_kickoff_at at time zone public.tournament_tz())::date;

-- Option lists for admin dropdowns
create view public.v_category_options with (security_invoker = on) as
select c.id, c.name || ' (' || e.name || ')' as label, c.edition_id
from public.categories c join public.editions e on e.id = c.edition_id;

create view public.v_group_options with (security_invoker = on) as
select g.id, c.name || ', Group ' || g.code as label, g.category_id
from public.groups g join public.categories c on c.id = g.category_id;

create view public.v_entry_options with (security_invoker = on) as
select te.id, t.name || ' (' || coalesce(c.short_name, c.name) || ')' as label, te.category_id
from public.team_entries te
join public.teams t on t.id = te.team_id
join public.categories c on c.id = te.category_id;

create view public.v_match_options with (security_invoker = on) as
select vm.id,
  coalesce(to_char(vm.planned_kickoff_at at time zone public.tournament_tz(), 'DD Mon HH24:MI'), 'Date TBD') || '  ' ||
  vm.home_name || ' v ' || vm.away_name || ' (' || coalesce(vm.category_short, vm.category_name) || ')' as label,
  vm.category_id, vm.planned_kickoff_at
from public.v_matches vm;

-- ---------------------------------------------------------------------
-- Admin functions (called from the admin panel)
-- ---------------------------------------------------------------------

-- Push every not-yet-started match on the same day, from a given match onward.
create or replace function public.shift_schedule(p_from_match uuid, p_minutes int) returns int
language plpgsql security definer set search_path = public as $$
declare v_from timestamptz; v_count int;
begin
  if not public.is_admin() then raise exception 'Only admins can change the schedule.'; end if;
  select planned_kickoff_at into v_from from public.matches where id = p_from_match;
  if v_from is null then raise exception 'Match not found.'; end if;

  update public.matches set
    original_kickoff_at = coalesce(original_kickoff_at, planned_kickoff_at),
    planned_kickoff_at  = planned_kickoff_at + make_interval(mins => p_minutes)
  where status in ('scheduled','delayed')
    and planned_kickoff_at >= v_from
    and (planned_kickoff_at at time zone public.tournament_tz())::date
      = (v_from at time zone public.tournament_tz())::date;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function public.match_winner(p_match uuid, p_loser boolean default false) returns uuid
language plpgsql stable as $$
declare m public.matches%rowtype; w uuid; l uuid;
begin
  select * into m from public.matches where id = p_match;
  if not found or m.status <> 'finished' then return null; end if;
  if m.home_score > m.away_score then w := m.home_entry_id; l := m.away_entry_id;
  elsif m.away_score > m.home_score then w := m.away_entry_id; l := m.home_entry_id;
  elsif coalesce(m.home_penalties, 0) > coalesce(m.away_penalties, 0) then w := m.home_entry_id; l := m.away_entry_id;
  elsif coalesce(m.away_penalties, 0) > coalesce(m.home_penalties, 0) then w := m.away_entry_id; l := m.home_entry_id;
  else return null;
  end if;
  return case when p_loser then l else w end;
end $$;

-- Turn a placeholder into a team entry, or null if it can't be decided yet.
--   "A1"    -> 1st in Group A (only once all of Group A's matches are finished)
--   "P2"    -> 2nd in the whole category (league format)
--   "W:SF1" -> winner of the match with code SF1;  "L:SF1" -> its loser
create or replace function public.resolve_slot(p_category uuid, p_placeholder text) returns uuid
language plpgsql stable as $$
declare v_code text; v_pos int; v_group uuid; v_match uuid;
begin
  if p_placeholder is null then return null; end if;
  p_placeholder := upper(trim(p_placeholder));

  if p_placeholder ~ '^[WL]:.+$' then
    select id into v_match from public.matches
    where category_id = p_category and upper(code) = substring(p_placeholder from 3);
    if v_match is null then return null; end if;
    return public.match_winner(v_match, left(p_placeholder, 1) = 'L');
  end if;

  if p_placeholder ~ '^P[0-9]+$' then
    v_pos := substring(p_placeholder from 2)::int;
    if exists (select 1 from public.matches where category_id = p_category and stage = 'group'
               and status not in ('finished','postponed')) then return null; end if;
    return (select entry_id from public.v_standings where category_id = p_category and overall_position = v_pos);
  end if;

  if p_placeholder ~ '^[A-Z]+[0-9]+$' then
    v_code := substring(p_placeholder from '^[A-Z]+');
    v_pos  := substring(p_placeholder from '[0-9]+$')::int;
    select id into v_group from public.groups where category_id = p_category and upper(code) = v_code;
    if v_group is null then return null; end if;
    if exists (select 1 from public.matches where group_id = v_group and stage = 'group'
               and status not in ('finished','postponed')) then return null; end if;
    return (select entry_id from public.v_standings where group_id = v_group and position = v_pos);
  end if;

  return null;
end $$;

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

-- Awards that make themselves: when a category's final ends, Champions and Runners-up are set from it,
-- the category's top scorer becomes Top Scorer, and the goalkeeper with the most clean sheets Best Goalkeeper.
-- "auto" marks an award the database made and nobody has edited since. Only those are updated again
-- (when the final's result is corrected); an award an admin has created or edited is never touched.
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

revoke execute on function public.recompute_match_score(uuid) from public, anon, authenticated;
revoke execute on function public.shift_schedule(uuid, int) from public, anon;
revoke execute on function public.resolve_placeholders(uuid) from public, anon;

-- ---------------------------------------------------------------------
-- Row Level Security: everyone can read, only admins can write.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['editions','categories','groups','teams','players','team_entries',
                           'squad_entries','matches','match_events','news_photos','awards'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "Public read" on public.%I for select using (true)', t);
    execute format('create policy "Admin insert" on public.%I for insert to authenticated with check (public.is_admin())', t);
    execute format('create policy "Admin update" on public.%I for update to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('create policy "Admin delete" on public.%I for delete to authenticated using (public.is_admin())', t);
  end loop;
end $$;

alter table public.news enable row level security;
create policy "Public read published" on public.news for select using (is_published or public.is_admin());
create policy "Admin insert" on public.news for insert to authenticated with check (public.is_admin());
create policy "Admin update" on public.news for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "Admin delete" on public.news for delete to authenticated using (public.is_admin());

alter table public.admins enable row level security;
create policy "Admins can see themselves" on public.admins for select to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- API privileges. New Supabase projects no longer grant these automatically,
-- so without them every request fails with "permission denied for table".
-- Row Level Security above still decides which rows each role can touch.
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['editions','categories','groups','teams','players','team_entries',
                           'squad_entries','matches','match_events','news','news_photos','awards'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
  end loop;
  for t in select viewname from pg_views where schemaname = 'public' and viewname like 'v\_%' loop
    execute format('grant select on public.%I to anon, authenticated', t);
  end loop;
end $$;

grant select on public.admins to authenticated;

grant execute on function public.is_admin(), public.tournament_tz() to anon, authenticated;
grant execute on function public.shift_schedule(uuid, int), public.resolve_placeholders(uuid),
  public.match_winner(uuid, boolean), public.resolve_slot(uuid, text) to authenticated;
revoke execute on function public.resolve_bracket(uuid, boolean), public.matches_auto_bracket() from public, anon, authenticated;
revoke execute on function public.auto_awards(uuid), public.awards_mark_edited() from public, anon, authenticated;
revoke execute on function public.generate_knockouts(uuid, int, boolean) from public, anon;
grant execute on function public.generate_knockouts(uuid, int, boolean) to authenticated;
revoke execute on function public.generate_direct_knockouts(uuid, uuid[], boolean) from public, anon;
grant execute on function public.generate_direct_knockouts(uuid, uuid[], boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Realtime: push live score changes to browsers
-- ---------------------------------------------------------------------
alter table public.match_events replica identity full;
alter publication supabase_realtime add table public.matches, public.match_events;

-- ---------------------------------------------------------------------
-- Storage bucket for logos, player photos and news photos
-- ---------------------------------------------------------------------
-- Uploads are capped at 500 KB and images only, to stay inside the free plan's storage.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 512000, array['image/jpeg','image/png','image/webp','image/gif','image/svg+xml'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "Admin upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_admin());
create policy "Admin update media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and public.is_admin());
create policy "Admin delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.is_admin());
