-- Feral Leagues and accounts: tables and the functions the pages call (POST /rest/v1/rpc/<name>).
-- Run once in a new Supabase project (SQL editor, or `supabase db push`). Every table has row level
-- security on and no policy: the browser reaches the data only through these functions, which check
-- auth.uid() themselves, and the "league" edge function uses the service role.
--
-- Divisions: 1 Feral (top) to 5 Walk (where everyone starts). Each week (Monday to Friday, New York
-- time) a player sits in a group of up to 30 in a division; the first five go up and the last five go
-- down when the week closes. A session's points are its return minus the S&P 500's that session.

create table if not exists public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null,
  created_at timestamptz not null default now(),
  admin boolean not null default false,
  banned boolean not null default false,
  bot boolean not null default false
);
create unique index if not exists players_handle_lower on public.players (lower(handle));

create table if not exists public.sessions (
  user_id uuid not null references public.players (id) on delete cascade,
  day date not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  points numeric,
  ret numeric,
  cash numeric not null default 100000,
  pos jsonb not null default '{}',
  fills jsonb not null default '[]',
  primary key (user_id, day)
);
create index if not exists sessions_scored on public.sessions (day) where points is not null;

create table if not exists public.seats (
  week date not null,
  user_id uuid not null references public.players (id) on delete cascade,
  division int not null check (division between 1 and 5),
  grp int not null,
  primary key (week, user_id)
);
create index if not exists seats_group on public.seats (week, division, grp);

create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  owner uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.league_members (
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references public.players (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);

alter table public.players enable row level security;
alter table public.sessions enable row level security;
alter table public.seats enable row level security;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;

-- ---------------------------------------------------------------- helpers

create or replace function public._today() returns date language sql stable
as $$ select (now() at time zone 'America/New_York')::date $$;

create or replace function public._monday(d date) returns date language sql immutable
as $$ select d - (extract(isodow from d)::int - 1) $$;

create or replace function public._open(d date) returns boolean language sql immutable
as $$ select extract(isodow from d) < 6 $$;

create or replace function public._played(uid uuid) returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from sessions where user_id = uid and day = _today() and points is not null) $$;

create or replace function public._division(uid uuid) returns int language sql stable security definer set search_path = public
as $$ select coalesce((select division from seats where user_id = uid order by week desc limit 1), 5) $$;

/** A group's table for a week. hide leaves out today's scores (for a viewer who has not played today). */
create or replace function public._group(w date, dv int, g int, viewer uuid, hide boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with base as (
    select p.id, p.handle, p.bot,
      coalesce(sum(s.points) filter (where not hide or s.day < _today()), 0) as pts,
      count(s.points) filter (where not hide or s.day < _today()) as n,
      coalesce(sum(s.points) filter (where s.day < _today()), 0) as pts0,
      count(s.points) filter (where s.day < _today()) as n0,
      (select jsonb_agg((select round(x.points, 2) from sessions x where x.user_id = p.id and x.day = w + i and x.points is not null and (not hide or x.day < _today())) order by i)
         from generate_series(0, 4) i) as d
    from seats st
    join players p on p.id = st.user_id
    left join sessions s on s.user_id = st.user_id and s.day between w and w + 4 and s.points is not null
    where st.week = w and st.division = dv and st.grp = g
    group by p.id, p.handle, p.bot
  ), ranked as (
    select *, row_number() over (order by (n > 0) desc, pts desc, handle) as place,
      case when n0 > 0 then row_number() over (order by (n0 > 0) desc, pts0 desc, handle) end as was
    from base
  )
  select coalesce(jsonb_agg(jsonb_build_object('h', handle, 'me', id = viewer, 'b', bot, 'n', n, 'p', round(pts, 2), 'place', place, 'was', was, 'd', d) order by place), '[]')
  from ranked
$$;

/** Where a player finished a week in their group. */
create or replace function public._result(w date, uid uuid)
returns table (place int, size int, n int, pts numeric, division int, grp int)
language sql stable security definer set search_path = public as $$
  with me as (select division, grp from seats where week = w and user_id = uid),
  g as (
    select st.user_id, coalesce(sum(s.points), 0) as pts, count(s.points) as n
    from seats st join me on st.division = me.division and st.grp = me.grp
    left join sessions s on s.user_id = st.user_id and s.day between w and w + 4 and s.points is not null
    where st.week = w group by st.user_id
  ), r as (
    select g.*, row_number() over (order by (g.n > 0) desc, g.pts desc, (select handle from players where id = g.user_id)) as place, count(*) over () as size from g
  )
  select r.place::int, r.size::int, r.n::int, round(r.pts, 2), me.division, me.grp from r, me where r.user_id = uid
$$;

/** 1 promoted, -1 relegated, 0 stayed. */
create or replace function public._moved(place int, size int, n int, dv int) returns int language sql immutable as $$
  select case when n > 0 and place <= 5 and dv > 1 then 1 when place > size - 5 and dv < 5 then -1 else 0 end
$$;

/** Gives the player a seat this week: the division their last week earned, the first group with room. */
create or replace function public._ensure_seat(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  w date := _monday(_today());
  prev seats;
  r record;
  dv int := 5;
  g int;
begin
  if exists (select 1 from seats where week = w and user_id = uid) then return; end if;
  select * into prev from seats where user_id = uid and week < w order by week desc limit 1;
  if prev.user_id is not null then
    select * into r from _result(prev.week, uid);
    dv := prev.division - _moved(r.place, r.size, r.n, prev.division);
  end if;
  perform pg_advisory_xact_lock(hashtext('feral-seats-' || w::text || '-' || dv::text));
  select s.grp into g from seats s where s.week = w and s.division = dv group by s.grp having count(*) < 30 order by s.grp limit 1;
  if g is null then select coalesce(max(s.grp), 0) + 1 into g from seats s where s.week = w and s.division = dv; end if;
  insert into seats (week, user_id, division, grp) values (w, uid, dv, g) on conflict do nothing;
end $$;

create or replace function public._history(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('week', st.week, 'division', st.division, 'place', r.place, 'p', r.pts, 'moved', _moved(r.place, r.size, r.n, st.division)) order by st.week desc), '[]')
  from seats st cross join lateral _result(st.week, st.user_id) r
  where st.user_id = uid and st.week < _monday(_today())
$$;

create or replace function public._year(uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with y as (
    select s.user_id, sum(s.points) as p from sessions s join players pl on pl.id = s.user_id and not pl.bot and not pl.banned
    where s.points is not null and s.day >= date_trunc('year', _today())::date group by s.user_id
  ), r as (select user_id, p, rank() over (order by p desc) as rk, count(*) over () as n from y)
  select jsonb_build_object('p', round(p, 1), 'rank', rk, 'of', n) from r where user_id = uid
$$;

/** Players ranked by points per month ('YYYY-MM') or year ('YYYY'), days before today only. */
create or replace function public._ranked(fmt text)
returns table (per text, user_id uuid, rk bigint, pts numeric, n bigint)
language sql stable security definer set search_path = public as $$
  select per, user_id, row_number() over (partition by per order by pts desc, user_id), pts, n from (
    select to_char(s.day, fmt) as per, s.user_id, sum(s.points) as pts, count(*) as n
    from sessions s join players p on p.id = s.user_id and not p.bot and not p.banned
    where s.points is not null and s.day < _today() group by 1, 2
  ) x
$$;

create or replace function public._code() returns text language plpgsql volatile set search_path = public as $$
declare a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    select string_agg(substr(a, 1 + floor(random() * 32)::int, 1), '') into c from generate_series(1, 8);
    exit when not exists (select 1 from leagues where code = c);
  end loop;
  return c;
end $$;

-- ---------------------------------------------------------------- the pages' calls

create or replace function public.league_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := _today();
  w date := _monday(_today());
  me players;
  st seats;
  s sessions;
  played boolean;
  streak int := 0;
  d date;
  dv int;
  g int;
begin
  if uid is not null then select * into me from players where id = uid; end if;
  if me.id is not null and not me.banned then
    perform _ensure_seat(uid);
    select * into st from seats where week = w and user_id = uid;
  end if;
  if me.id is not null then select * into s from sessions where user_id = uid and day = today; end if;
  played := s.points is not null;
  if st.user_id is not null then dv := st.division; g := st.grp;
  else
    -- someone signed out sees a group of the bottom division
    select x.division, x.grp into dv, g from seats x where x.week = w order by x.division desc, x.grp limit 1;
    dv := coalesce(dv, 5); g := coalesce(g, 1);
  end if;
  if me.id is not null then
    d := case when played then today else today - 1 end;
    loop
      while not _open(d) loop d := d - 1; end loop;
      exit when not exists (select 1 from sessions where user_id = uid and day = d and points is not null);
      streak := streak + 1;
      d := d - 1;
    end loop;
  end if;
  return jsonb_build_object(
    'signed', uid is not null,
    'player', case when me.id is not null then jsonb_build_object('handle', me.handle) end,
    'open', _open(today),
    'day', today,
    'week', w,
    'today', jsonb_build_object('started', s.user_id is not null, 'played', played, 'p', round(s.points, 2)),
    'group', jsonb_build_object('division', dv, 'grp', g, 'rows', _group(w, dv, g, uid, not played)),
    'groups', (select coalesce(jsonb_object_agg(division, n), '{}') from (select division, count(distinct grp) as n from seats where week = w group by division) x),
    'streak', streak,
    'best', (select jsonb_build_object('p', round(points, 2), 'day', day) from sessions where user_id = uid and points is not null order by points desc limit 1),
    'year', _year(uid),
    'history', case when me.id is not null then _history(uid) else '[]'::jsonb end
  );
end $$;

create or replace function public.league_extra() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'admin', coalesce((select admin from players where id = auth.uid()), false),
    'banned', coalesce((select banned from players where id = auth.uid()), false),
    'winner', (select jsonb_build_object('h', p.handle, 'p', round(s.points, 2), 'day', s.day) from sessions s join players p on p.id = s.user_id and not p.bot and not p.banned
               where s.points is not null and s.day = (select max(day) from sessions where points is not null and day < _today()) order by s.points desc limit 1)
  )
$$;

/** Everyone, for a day (today, once you have played it), the month or the year. */
create or replace function public.league_table(per text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := _today();
  d0 date;
  d1 date := today;
begin
  if per = 'day' then
    if _open(today) and not _played(uid) then return jsonb_build_object('locked', true); end if;
    d0 := case when _open(today) then today else (select max(day) from sessions where points is not null and day <= today) end;
    d1 := d0;
  elsif per = 'month' then d0 := date_trunc('month', today)::date;
  else d0 := date_trunc('year', today)::date;
  end if;
  return (
    with t as (
      select p.id, p.handle as h, p.bot as b, sum(s.points) as pts, count(*) as n, _division(p.id) as dv
      from sessions s join players p on p.id = s.user_id and not p.banned
      where s.points is not null and s.day between d0 and d1
      group by p.id
    ), r as (select *, row_number() over (order by pts desc, h) as place, count(*) over () as cnt from t)
    select jsonb_build_object(
      'locked', false,
      'of', coalesce(max(cnt), 0),
      'rows', coalesce(jsonb_agg(jsonb_build_object('h', h, 'b', b, 'me', id = uid, 'place', place, 'dv', dv, 'n', n, 'p', round(pts, 2)) order by place) filter (where place <= 50), '[]'),
      'me', (select jsonb_build_object('h', r2.h, 'place', r2.place, 'dv', r2.dv, 'n', r2.n, 'p', round(r2.pts, 2)) from r r2 where r2.id = uid)
    ) from r
  );
end $$;

create or replace function public.league_set_handle(h text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{"error":"signin"}'; end if;
  if h is null or h !~ '^[A-Za-z0-9._]{3,20}$' then return '{"error":"shape"}'; end if;
  if exists (select 1 from players where lower(handle) = lower(h) and id <> uid) then return '{"error":"taken"}'; end if;
  insert into players (id, handle) values (uid, h) on conflict (id) do update set handle = excluded.handle;
  return '{"ok":true}';
exception when unique_violation then
  return '{"error":"taken"}';
end $$;

create or replace function public.league_profile(h text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  today date := _today();
  p players;
  see boolean;
begin
  select * into p from players where lower(handle) = lower(h);
  if p.id is null then return '{"error":"none"}'; end if;
  see := p.id = uid or _played(uid); -- today's score shows once you have played today
  return jsonb_build_object(
    'handle', p.handle, 'bot', p.bot, 'banned', p.banned, 'own', p.id = uid,
    'since', p.created_at::date, 'today', today, 'division', _division(p.id),
    'stats', (select jsonb_build_object('n', count(*), 'total', round(coalesce(sum(points), 0), 1), 'avg', round(coalesce(avg(points), 0), 2),
                'won', count(*) filter (where points > 0), 'best', round(max(points), 2), 'worst', round(min(points), 2))
              from sessions where user_id = p.id and points is not null and (day < today or see)),
    'year', _year(p.id),
    'honours', jsonb_build_object(
      'months', (select coalesce(jsonb_agg(per order by per), '[]') from _ranked('YYYY-MM') where user_id = p.id and rk = 1 and per < to_char(today, 'YYYY-MM')),
      'weeks', (select count(*) from seats st cross join lateral _result(st.week, st.user_id) r where st.user_id = p.id and st.week < _monday(today) and r.place = 1 and r.n > 0),
      'ups', (select count(*) from seats st cross join lateral _result(st.week, st.user_id) r where st.user_id = p.id and st.week < _monday(today) and _moved(r.place, r.size, r.n, st.division) = 1)
    ),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'p', round(points, 2), 'ret', round(ret, 2), 'f', jsonb_array_length(fills)) order by day desc), '[]')
                 from (select * from sessions where user_id = p.id and points is not null and (day < today or see) order by day desc limit 60) x),
    'weeks', _history(p.id)
  );
end $$;

create or replace function public.league_honours() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'months', (select coalesce(jsonb_agg(jsonb_build_object('per', per, 'open', per = to_char(_today(), 'YYYY-MM'), 'top', top) order by per desc), '[]')
               from (select r.per, jsonb_agg(jsonb_build_object('h', p.handle, 'p', round(r.pts, 1), 'n', r.n) order by r.rk) as top
                     from _ranked('YYYY-MM') r join players p on p.id = r.user_id where r.rk <= 3 group by r.per) x),
    'years', (select coalesce(jsonb_agg(jsonb_build_object('per', per, 'open', per = to_char(_today(), 'YYYY'), 'top', top) order by per desc), '[]')
              from (select r.per, jsonb_agg(jsonb_build_object('h', p.handle, 'p', round(r.pts, 1), 'n', r.n) order by r.rk) as top
                    from _ranked('YYYY') r join players p on p.id = r.user_id where r.rk <= 3 group by r.per) x)
  )
$$;

-- ---------------------------------------------------------------- private leagues

/** A league's players: points for the week (with the day by day) or since the league opened. */
create or replace function public._lrows(lid uuid, viewer uuid, a date, wk boolean, hide boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  with t as (
    select p.id, p.handle, p.bot, coalesce(sum(s.points), 0) as pts, count(s.points) as n, _division(p.id) as dv,
      case when wk then (select jsonb_agg((select round(x.points, 2) from sessions x where x.user_id = p.id and x.day = a + i and x.points is not null and (not hide or x.day < _today())) order by i)
                         from generate_series(0, 4) i) end as d
    from league_members m join players p on p.id = m.user_id
    left join sessions s on s.user_id = p.id and s.points is not null and s.day >= a and (not hide or s.day < _today())
    where m.league_id = lid
    group by p.id, p.handle, p.bot
  )
  select coalesce(jsonb_agg(jsonb_build_object('h', handle, 'me', id = viewer, 'b', bot, 'dv', dv, 'n', n, 'p', round(pts, 2), 'd', d) order by (n > 0) desc, pts desc, handle), '[]') from t
$$;

create or replace function public._lplace(lid uuid, uid uuid, w date, hide boolean) returns int
language sql stable security definer set search_path = public as $$
  select place::int from (
    select m.user_id, row_number() over (order by count(s.points) > 0 desc, coalesce(sum(s.points), 0) desc, min(p.handle)) as place
    from league_members m join players p on p.id = m.user_id
    left join sessions s on s.user_id = m.user_id and s.points is not null and s.day between w and w + 4 and (not hide or s.day < _today())
    where m.league_id = lid group by m.user_id
  ) z where user_id = uid
$$;

create or replace function public.league_mine(lid uuid, per text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  w date := _monday(_today());
  hide boolean;
  v leagues;
begin
  if uid is null then return '{"error":"signin"}'; end if;
  if not exists (select 1 from players where id = uid) then return '{"error":"name"}'; end if;
  hide := not _played(uid);
  select l.* into v from leagues l join league_members m on m.league_id = l.id and m.user_id = uid
  order by (l.id = lid) desc nulls last, m.joined_at limit 1;
  return jsonb_build_object(
    'leagues', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'n', (select count(*) from league_members x where x.league_id = l.id), 'place', _lplace(l.id, uid, w, hide)) order by m.joined_at), '[]')
                from leagues l join league_members m on m.league_id = l.id and m.user_id = uid),
    'view', case when v.id is null then null else jsonb_build_object(
      'id', v.id, 'name', v.name, 'code', v.code, 'mine', v.owner = uid, 'locked', false,
      'rows', _lrows(v.id, uid, case when per = 'week' then w else v.created_at::date end, per = 'week', hide)) end
  );
end $$;

create or replace function public.league_create(nm text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me players; lid uuid;
begin
  if uid is null then return '{"error":"signin"}'; end if;
  select * into me from players where id = uid;
  if me.id is null then return '{"error":"name"}'; end if;
  if me.banned then return '{"error":"banned"}'; end if;
  nm := btrim(coalesce(nm, ''));
  if length(nm) < 3 or length(nm) > 40 then return '{"error":"shape"}'; end if;
  if (select count(*) from leagues where owner = uid) >= 10 then return '{"error":"many"}'; end if;
  insert into leagues (name, code, owner) values (nm, _code(), uid) returning id into lid;
  insert into league_members (league_id, user_id) values (lid, uid);
  return jsonb_build_object('ok', true, 'id', lid);
end $$;

create or replace function public.league_join(c text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); me players; l leagues;
begin
  if uid is null then return '{"error":"signin"}'; end if;
  select * into me from players where id = uid;
  if me.id is null then return '{"error":"name"}'; end if;
  if me.banned then return '{"error":"banned"}'; end if;
  -- "ABCD-EFGH", "abcdefgh" or the whole invitation link
  c := upper(regexp_replace(coalesce(substring(c from 'join=([A-Za-z0-9-]+)'), c, ''), '[^A-Za-z0-9]', '', 'g'));
  select * into l from leagues where code = c;
  if l.id is null then return '{"error":"code"}'; end if;
  if exists (select 1 from league_members where league_id = l.id and user_id = uid) then return jsonb_build_object('ok', true, 'id', l.id); end if;
  if (select count(*) from league_members where league_id = l.id) >= 50 then return '{"error":"full"}'; end if;
  insert into league_members (league_id, user_id) values (l.id, uid);
  return jsonb_build_object('ok', true, 'id', l.id);
end $$;

create or replace function public.league_leave(lid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return '{"error":"signin"}'; end if;
  if exists (select 1 from leagues where id = lid and owner = uid) then
    delete from leagues where id = lid; -- closed for everyone
  else
    delete from league_members where league_id = lid and user_id = uid;
  end if;
  return '{"ok":true}';
end $$;

create or replace function public.league_recode(lid uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return '{"error":"signin"}'; end if;
  if not exists (select 1 from leagues where id = lid and owner = auth.uid()) then return '{"error":"owner"}'; end if;
  update leagues set code = _code() where id = lid;
  return '{"ok":true}';
end $$;

create or replace function public.league_expel(lid uuid, h text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l leagues; target uuid;
begin
  if uid is null then return '{"error":"signin"}'; end if;
  select * into l from leagues where id = lid;
  if l.id is null then return '{"error":"none"}'; end if;
  if l.owner <> uid and not coalesce((select admin from players where id = uid), false) then return '{"error":"owner"}'; end if;
  select id into target from players where lower(handle) = lower(h);
  if target is null or target = l.owner then return '{"error":"none"}'; end if;
  delete from league_members where league_id = lid and user_id = target;
  return '{"ok":true}';
end $$;

/** An administrator shuts a player out (deleting their scores and leagues) or lets them back. */
create or replace function public.league_admin_ban(h text, shut boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare target players;
begin
  if not coalesce((select admin from players where id = auth.uid()), false) then return '{"error":"admin"}'; end if;
  select * into target from players where lower(handle) = lower(h);
  if target.id is null then return '{"error":"none"}'; end if;
  if shut then
    update players set banned = true where id = target.id;
    delete from sessions where user_id = target.id;
    delete from leagues where owner = target.id;
    delete from league_members where user_id = target.id;
    delete from seats where user_id = target.id and week = _monday(_today());
  else
    update players set banned = false where id = target.id;
  end if;
  return '{"ok":true}';
end $$;

/** The Account page's "Delete my account": the user, and through the cascades everything of theirs. */
create or replace function public.delete_account() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return '{"error":"signin"}'; end if;
  delete from auth.users where id = auth.uid();
  return '{"ok":true}';
end $$;

-- ---------------------------------------------------------------- who may call what

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.league_state(), public.league_extra(), public.league_table(text), public.league_set_handle(text),
  public.league_profile(text), public.league_honours(), public.league_mine(uuid, text), public.league_create(text),
  public.league_join(text), public.league_leave(uuid), public.league_recode(uuid), public.league_expel(uuid, text),
  public.league_admin_ban(text, boolean), public.delete_account()
  to anon, authenticated;
grant execute on function public._ensure_seat(uuid) to service_role;
