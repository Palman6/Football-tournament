-- =====================================================================
-- Demo data for testing (optional). Creates a "Demo Cup" edition that
-- starts today, with 3 categories, teams, squads and a full schedule.
-- Run AFTER schema.sql, and once only: while a "Demo Cup" exists, a
-- second run is refused and adds nothing.
-- To delete the demo data again, run remove-demo.sql.
-- =====================================================================
do $$
declare
  v_edition uuid;
  v_today date := (now() at time zone public.tournament_tz())::date;
  v_cat uuid; v_group uuid; v_team uuid; v_entry uuid; v_player uuid;
  v_slot int := 0;
  v_kick timestamptz;
  firsts text[] := array['Karma','Sonam','Tashi','Pema','Dorji','Ugyen','Kinley','Jigme','Tshering','Namgay','Dechen','Yeshi'];
  lasts  text[] := array['Wangchuk','Dorji','Tenzin','Wangmo','Lhamo','Norbu','Penjor','Zangmo','Rinzin','Choden','Gyeltshen','Dema'];
  positions text[] := array['GK','DF','DF','MF','MF','FW','FW','DF','MF'];
  cat record; grp record; fx record; i int; j int;
  pairs int[] := array[1,2, 3,4, 1,3, 2,4, 1,4, 2,3];   -- round-robin for 4 teams
begin
  if exists (select 1 from public.editions where name = 'Demo Cup') then
    raise exception 'The demo data is already in this database, so nothing was added. To start it afresh, run remove-demo.sql first.';
  end if;

  insert into public.editions (name, venue, start_date, end_date, is_current)
  values ('Demo Cup', 'Changlimithang Ground', v_today, v_today + 3, false)
  returning id into v_edition;
  update public.editions set is_current = false where is_current;
  update public.editions set is_current = true where id = v_edition;

  create temp table demo_cats (name text, short text, gender public.category_gender, min_age int,
    half int, color text, sort int, birth_from int, groups text[], teams text[]) on commit drop;
  insert into demo_cats values
    ('Open', 'Open', 'open', null, 20, '#0E4D3B', 1, 1996,
      array['A','B'],
      array['Paro Valley FC','Chuzom Rovers','Dochula Peaks','Haa Highlanders',
            'Punakha Rapids','Wangdue Warriors','Tang Valley','Gelephu Stars']),
    ('Veterans 30+', 'Vets 30+', 'men', 30, 15, '#3B4FA0', 2, 1978,
      array['A'], array['Paro Valley FC','Chuzom Rovers','Haa Highlanders','Punakha Rapids']),
    ('Women', 'Women', 'women', null, 15, '#B03A7A', 3, 1997,
      array['A'], array['Dochula Peaks','Paro Valley FC','Tang Valley','Gelephu Stars']);

  create temp table demo_fixtures (cat_id uuid, group_id uuid, round int, sort int,
    home uuid, away uuid) on commit drop;

  for cat in select * from demo_cats order by sort loop
    insert into public.categories (edition_id, name, short_name, gender, min_age, half_length_minutes,
      break_minutes, badge_color, sort_order)
    values (v_edition, cat.name, cat.short, cat.gender, cat.min_age, cat.half, 5, cat.color, cat.sort)
    returning id into v_cat;

    for i in 1 .. array_length(cat.groups, 1) loop
      insert into public.groups (category_id, code, name)
      values (v_cat, cat.groups[i], 'Group ' || cat.groups[i]) returning id into v_group;

      create temp table if not exists demo_group_entries (n int, entry uuid) on commit drop;
      truncate demo_group_entries;

      for j in 1 .. 4 loop
        insert into public.teams (name, short_name, bio)
        values (cat.teams[(i - 1) * 4 + j], upper(left(replace(cat.teams[(i - 1) * 4 + j], ' ', ''), 3)), 'Demo team')
        on conflict (name) do update set name = excluded.name
        returning id into v_team;

        insert into public.team_entries (team_id, category_id, group_id, coach)
        values (v_team, v_cat, v_group, firsts[1 + (j * 3) % 12] || ' ' || lasts[1 + (j * 5 + i) % 12])
        returning id into v_entry;
        insert into demo_group_entries values (j, v_entry);

        for k in 1 .. 9 loop
          insert into public.players (full_name, dob, position, bio)
          values (firsts[1 + (k * 7 + j * 3 + i + cat.sort) % 12] || ' ' || lasts[1 + (k * 5 + j + cat.sort * 2) % 12],
                  make_date(cat.birth_from + (k + j) % 8, 1 + (k * 3) % 12, 1 + (k * 7) % 27),
                  positions[k], 'Demo player')
          returning id into v_player;
          insert into public.squad_entries (team_entry_id, player_id, jersey_no, is_captain)
          values (v_entry, v_player, case when k = 1 then 1 else k + 3 end, k = 4);
        end loop;
      end loop;

      for r in 1 .. 3 loop
        for p in 0 .. 1 loop
          insert into demo_fixtures values (v_cat, v_group, r, cat.sort,
            (select entry from demo_group_entries where n = pairs[(r - 1) * 4 + p * 2 + 1]),
            (select entry from demo_group_entries where n = pairs[(r - 1) * 4 + p * 2 + 2]));
        end loop;
      end loop;
    end loop;
  end loop;

  -- Group matches: 45-minute slots, 10 a day from 09:00, categories interleaved.
  for fx in select * from demo_fixtures order by round, sort, group_id loop
    v_kick := ((v_today + (v_slot / 10)) + time '09:00' + make_interval(mins => (v_slot % 10) * 45))
              at time zone public.tournament_tz();
    insert into public.matches (category_id, group_id, stage, home_entry_id, away_entry_id, planned_kickoff_at)
    values (fx.cat_id, fx.group_id, 'group', fx.home, fx.away, v_kick);
    v_slot := v_slot + 1;
  end loop;

  -- Knockouts with placeholders, filled in later with "Update bracket" in admin.
  v_slot := 30; -- day 4
  for fx in
    select c.id as cat_id, k.stage::public.match_stage as stage, k.code, k.h, k.a, k.n
    from public.categories c
    join (values
      ('Open','semi_final','SF1','A1','B2',1), ('Open','semi_final','SF2','B1','A2',2),
      ('Veterans 30+','final','F','P1','P2',3), ('Women','final','F','P1','P2',4),
      ('Open','final','F','W:SF1','W:SF2',5)) as k(cat, stage, code, h, a, n) on k.cat = c.name
    where c.edition_id = v_edition order by k.n
  loop
    v_kick := ((v_today + 3) + time '10:00' + make_interval(mins => (fx.n - 1) * 60)) at time zone public.tournament_tz();
    insert into public.matches (category_id, stage, code, home_placeholder, away_placeholder, planned_kickoff_at)
    values (fx.cat_id, fx.stage, fx.code, fx.h, fx.a, v_kick);
  end loop;

  -- Play the first three matches and start the fourth, so every page has something to show.
  for fx in
    select m.id, m.home_entry_id, m.away_entry_id, row_number() over (order by m.planned_kickoff_at) as n
    from public.matches m join public.categories c on c.id = m.category_id
    where c.edition_id = v_edition order by m.planned_kickoff_at limit 4
  loop
    for i in 1 .. (case fx.n when 1 then 3 when 2 then 1 when 3 then 2 else 1 end) loop
      insert into public.match_events (match_id, team_entry_id, player_id, assist_player_id, type, minute)
      select fx.id, e.entry,
        (select player_id from public.squad_entries where team_entry_id = e.entry order by jersey_no desc offset (i % 3) limit 1),
        (select player_id from public.squad_entries where team_entry_id = e.entry order by jersey_no offset 3 + (i % 2) limit 1),
        'goal', 4 + i * 9
      from (select case when i % 2 = 1 then fx.home_entry_id else fx.away_entry_id end as entry) e;
    end loop;
    insert into public.match_events (match_id, team_entry_id, player_id, type, minute)
    select fx.id, fx.away_entry_id,
      (select player_id from public.squad_entries where team_entry_id = fx.away_entry_id order by jersey_no offset 2 limit 1),
      'yellow', 17;

    if fx.n < 4 then
      update public.matches set status = 'finished', actual_kickoff_at = planned_kickoff_at,
        second_half_started_at = planned_kickoff_at + interval '25 minutes',
        finished_at = planned_kickoff_at + interval '45 minutes'
      where id = fx.id;
    else
      update public.matches set status = 'live', actual_kickoff_at = now() - interval '12 minutes' where id = fx.id;
    end if;
  end loop;

  insert into public.news (edition_id, type, title, summary, body) values
    (v_edition, 'announcement', 'Welcome to the Demo Cup',
     'Three categories, one ground, four days of football.',
     E'Matches start at 9:00 each morning. Follow live scores on this site.\n\nPlease arrive 30 minutes before your team''s kick-off for the kit check.'),
    (v_edition, 'team_news', 'Squad registration closes Friday',
     'Team managers must confirm squads and jersey numbers.',
     E'Veterans players must be 30 or older on the first day of the tournament.\n\nBring a photo ID for every player.');
end $$;
