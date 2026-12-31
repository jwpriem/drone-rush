-- Progress for Drone Rush. A player is only a random code: no name, e-mail or password.
create table if not exists players (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  cash bigint not null default 0 check (cash >= 0),
  best_time integer not null default 0,
  best_endless integer not null default 0,
  level integer not null default 1,             -- highest unlocked level; one past the last when all are finished
  upgrades jsonb not null default '{}'::jsonb,  -- owned upgrades, e.g. {"fire": 2}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every finished run, keyed by an id the game makes up, so a resent run never pays out twice.
create table if not exists runs (
  id uuid primary key,
  code text not null references players on delete cascade,
  mode text not null check (mode in ('time', 'endless', 'levels')),
  score integer not null check (score between 0 and 10000000),
  played_at timestamptz not null default now()
);
create index if not exists runs_code on runs (code);
-- for databases from before the levels
alter table runs add column if not exists level integer;  -- the level this run finished, if any
alter table runs drop constraint if exists runs_mode_check, add constraint runs_mode_check check (mode in ('time', 'endless', 'levels'));

-- Creates the player when p_start is given, books new runs, then purchases, and returns the progress.
-- Returns null when the code does not exist. A purchase is {"item", "level", "price"}; it only counts when it is
-- the next level and there is enough cash, so a resent purchase is never paid twice.
-- One transaction, so a running function never misses its procedure; p_buys has a default for functions that do not send it.
begin;
drop function if exists sync_progress(text, jsonb, jsonb);
create or replace function sync_progress(p_code text, p_start jsonb, p_runs jsonb, p_buys jsonb default '[]') returns jsonb
language plpgsql as $$
declare
  buy record;
begin
  if p_start is not null then
    insert into players (code, cash, best_time, best_endless, level, upgrades)
    values (p_code, (p_start->>'cash')::bigint, (p_start->>'time')::integer, (p_start->>'endless')::integer, coalesce((p_start->>'level')::integer, 1), coalesce(p_start->'upgrades', '{}'))
    on conflict do nothing;
  end if;
  if not exists (select from players where code = p_code) then
    return null;
  end if;

  with booked as (
    insert into runs (id, code, mode, score, level)
    select r.id, p_code, r.mode, r.score, r.level from jsonb_to_recordset(p_runs) as r(id uuid, mode text, score integer, level integer)
    on conflict do nothing
    returning mode, score, runs.level
  ), total as (
    select sum(score) as cash, max(score) filter (where mode = 'time') as time, max(score) filter (where mode = 'endless') as endless,
           max(booked.level) filter (where mode = 'levels') + 1 as level
    from booked
  )
  update players p
  set cash = p.cash + total.cash, best_time = greatest(p.best_time, total.time),
      best_endless = greatest(p.best_endless, total.endless), level = greatest(p.level, total.level), updated_at = now()
  from total
  where p.code = p_code and total.cash is not null;

  for buy in select b.item, b.level, b.price from jsonb_to_recordset(p_buys) as b(item text, level integer, price bigint) order by b.level loop
    update players
    set cash = cash - buy.price, upgrades = upgrades || jsonb_build_object(buy.item, buy.level), updated_at = now()
    where code = p_code and cash >= buy.price and coalesce((upgrades->>buy.item)::integer, 0) = buy.level - 1;
  end loop;

  return (
    select jsonb_build_object('cash', cash, 'best', jsonb_build_object('time', best_time, 'endless', best_endless), 'level', level, 'upgrades', upgrades)
    from players where code = p_code
  );
end $$;
commit;
