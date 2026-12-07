create extension if not exists pg_cron;

create table if not exists public.krillion_games (
  code text primary key check (code ~ '^[a-f0-9]{64}$'),
  game jsonb not null,
  owner_token_hash text not null check (owner_token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create table if not exists public.krillion_runs (
  id uuid primary key default gen_random_uuid(),
  game_code text not null references public.krillion_games(code) on delete cascade,
  username text not null check (char_length(username) between 1 and 40),
  run_token_hash text not null check (run_token_hash ~ '^[a-f0-9]{64}$'),
  score integer not null default 0 check (score >= 0),
  guesses jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists krillion_runs_game_started_idx
  on public.krillion_runs (game_code, started_at desc);

alter table public.krillion_games enable row level security;
alter table public.krillion_runs enable row level security;
revoke all on public.krillion_games, public.krillion_runs from anon, authenticated;

create or replace function public.create_krillion_game(
  p_code text,
  p_game jsonb,
  p_owner_token_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  created_expiry timestamptz;
begin
  delete from public.krillion_games where expires_at <= now();
  if p_code !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid game code.';
  end if;
  if p_owner_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid presenter credential.';
  end if;
  if octet_length(p_game::text) > 250000 then
    raise exception 'Game pack is too large.';
  end if;

  insert into public.krillion_games (code, game, owner_token_hash)
  values (p_code, p_game, p_owner_token_hash)
  returning expires_at into created_expiry;

  return jsonb_build_object('expires_at', created_expiry);
end;
$$;

create or replace function public.get_krillion_game(p_code text)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('game', game, 'expires_at', expires_at)
  from public.krillion_games
  where code = p_code and expires_at > now();
$$;

create or replace function public.start_krillion_run(
  p_code text,
  p_username text,
  p_run_token_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  run_id uuid;
begin
  delete from public.krillion_games where expires_at <= now();
  if char_length(trim(p_username)) not between 1 and 40 then
    raise exception 'Enter a username from 1 to 40 characters.';
  end if;
  if p_run_token_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid run credential.';
  end if;

  insert into public.krillion_runs (game_code, username, run_token_hash)
  select code, trim(p_username), p_run_token_hash
  from public.krillion_games
  where code = p_code and expires_at > now()
  returning id into run_id;

  if run_id is null then
    raise exception 'This game has expired or does not exist.';
  end if;
  return jsonb_build_object('run_id', run_id);
end;
$$;

create or replace function public.finish_krillion_run(
  p_code text,
  p_run_id uuid,
  p_run_token_hash text,
  p_score integer,
  p_guesses jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  completed timestamptz;
begin
  if p_score < 0 or jsonb_typeof(p_guesses) <> 'array' or octet_length(p_guesses::text) > 100000 then
    raise exception 'Invalid score submission.';
  end if;

  update public.krillion_runs as run
  set score = p_score, guesses = p_guesses, completed_at = now()
  from public.krillion_games as game
  where run.id = p_run_id
    and run.game_code = p_code
    and run.run_token_hash = p_run_token_hash
    and run.completed_at is null
    and game.code = run.game_code
    and game.expires_at > now()
  returning run.completed_at into completed;

  if completed is null then
    raise exception 'Run not found, already submitted, or game expired.';
  end if;
  return jsonb_build_object('completed_at', completed);
end;
$$;

create or replace function public.get_krillion_presenter(
  p_code text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  runs jsonb;
begin
  if not exists (
    select 1 from public.krillion_games
    where code = p_code and expires_at > now()
  ) then
    raise exception 'Game not found or expired.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'username', username,
    'score', score,
    'guesses', guesses,
    'startedAt', started_at,
    'completedAt', completed_at
  ) order by started_at desc), '[]'::jsonb)
  into runs
  from public.krillion_runs
  where game_code = p_code;

  return jsonb_build_object('total_plays', jsonb_array_length(runs), 'runs', runs);
end;
$$;

create or replace function public.reset_krillion_scores(
  p_code text,
  p_owner_token_hash text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  removed integer;
begin
  if not exists (
    select 1 from public.krillion_games
    where code = p_code
      and owner_token_hash = p_owner_token_hash
      and expires_at > now()
  ) then
    raise exception 'Presenter access denied or game expired.';
  end if;

  delete from public.krillion_runs where game_code = p_code;
  get diagnostics removed = row_count;
  return jsonb_build_object('deleted_runs', removed);
end;
$$;

revoke all on function public.create_krillion_game(text, jsonb, text) from public;
revoke all on function public.get_krillion_game(text) from public;
revoke all on function public.start_krillion_run(text, text, text) from public;
revoke all on function public.finish_krillion_run(text, uuid, text, integer, jsonb) from public;
revoke all on function public.get_krillion_presenter(text) from public;
revoke all on function public.reset_krillion_scores(text, text) from public;

grant execute on function public.create_krillion_game(text, jsonb, text) to anon, authenticated;
grant execute on function public.get_krillion_game(text) to anon, authenticated;
grant execute on function public.start_krillion_run(text, text, text) to anon, authenticated;
grant execute on function public.finish_krillion_run(text, uuid, text, integer, jsonb) to anon, authenticated;
grant execute on function public.get_krillion_presenter(text) to anon, authenticated;
grant execute on function public.reset_krillion_scores(text, text) to anon, authenticated;

select cron.schedule(
  'krillion-expired-game-cleanup',
  '0 * * * *',
  'delete from public.krillion_games where expires_at <= now()'
);
