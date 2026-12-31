-- Progress for Drone Rush. A player is only a random code: no name, e-mail or password.
create table if not exists players (
  code text primary key check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  cash bigint not null default 0 check (cash >= 0),
  best_time integer not null default 0,
  best_endless integer not null default 0,
  level integer not null default 1,             -- highest unlocked level
  upgrades jsonb not null default '{}'::jsonb,  -- owned upgrades, e.g. {"fire": 2}
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Every finished run, keyed by an id the game makes up, so a resent run never pays out twice.
create table if not exists runs (
  id uuid primary key,
  code text not null references players on delete cascade,
  mode text not null check (mode in ('time', 'endless')),
  score integer not null check (score between 0 and 10000000),
  played_at timestamptz not null default now()
);
create index if not exists runs_code on runs (code);

-- Creates the player when p_start is given, books new runs and returns the progress.
-- Returns null when the code does not exist.
create or replace function sync_progress(p_code text, p_start jsonb, p_runs jsonb) returns jsonb
language plpgsql as $$
begin
  if p_start is not null then
    insert into players (code, cash, best_time, best_endless)
    values (p_code, (p_start->>'cash')::bigint, (p_start->>'time')::integer, (p_start->>'endless')::integer)
    on conflict do nothing;
  end if;
  if not exists (select from players where code = p_code) then
    return null;
  end if;

  with booked as (
    insert into runs (id, code, mode, score)
    select r.id, p_code, r.mode, r.score from jsonb_to_recordset(p_runs) as r(id uuid, mode text, score integer)
    on conflict do nothing
    returning mode, score
  ), total as (
    select sum(score) as cash, max(score) filter (where mode = 'time') as time, max(score) filter (where mode = 'endless') as endless
    from booked
  )
  update players p
  set cash = p.cash + total.cash, best_time = greatest(p.best_time, total.time),
      best_endless = greatest(p.best_endless, total.endless), updated_at = now()
  from total
  where p.code = p_code and total.cash is not null;

  return (
    select jsonb_build_object('cash', cash, 'best', jsonb_build_object('time', best_time, 'endless', best_endless), 'level', level, 'upgrades', upgrades)
    from players where code = p_code
  );
end $$;
