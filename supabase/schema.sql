create extension if not exists pgcrypto;

create type public.poll_status as enum ('active', 'completed', 'closed');
create type public.poll_option_key as enum ('A', 'B');

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  status public.poll_status not null default 'active',
  option_a jsonb not null,
  option_b jsonb not null,
  target_player text,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  completed_at timestamptz,
  winner public.poll_option_key,
  tie_break boolean not null default false,
  double_event boolean not null default false,
  constraint valid_option_a check (jsonb_typeof(option_a) = 'object'),
  constraint valid_option_b check (jsonb_typeof(option_b) = 'object')
);

create unique index one_active_poll on public.polls ((status)) where status = 'active';
create index polls_history_idx on public.polls (completed_at desc) where status = 'completed';

create table public.votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  voter_id text not null,
  option public.poll_option_key not null,
  created_at timestamptz not null default now(),
  unique (poll_id, voter_id)
);

create index votes_poll_idx on public.votes (poll_id);

create table public.chaos_meter (
  id integer primary key check (id = 1),
  value integer not null default 0 check (value between 0 and 100)
);
insert into public.chaos_meter (id, value) values (1, 0) on conflict (id) do nothing;

alter table public.polls enable row level security;
alter table public.votes enable row level security;
alter table public.chaos_meter enable row level security;

create policy "Polls are publicly readable" on public.polls for select to anon, authenticated using (true);
create policy "Votes are publicly readable" on public.votes for select to anon, authenticated using (true);
create policy "Chaos meter is publicly readable" on public.chaos_meter for select to anon, authenticated using (true);

create or replace function public.start_poll(
  p_option_a jsonb,
  p_option_b jsonb,
  p_duration_seconds integer,
  p_target_player text default null
) returns public.polls
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll public.polls;
  v_chaos integer;
begin
  if p_duration_seconds < 5 or p_duration_seconds > 3600 then
    raise exception 'invalid_duration';
  end if;
  if jsonb_typeof(p_option_a) <> 'object' or jsonb_typeof(p_option_b) <> 'object' then
    raise exception 'invalid_options';
  end if;

  perform pg_advisory_xact_lock(318432);
  update public.polls set status = 'closed'
    where status = 'active';
  select value into v_chaos from public.chaos_meter where id = 1 for update;
  update public.chaos_meter set value = 0 where id = 1 and v_chaos >= 100;

  insert into public.polls (option_a, option_b, target_player, ends_at, double_event)
  values (p_option_a, p_option_b, nullif(trim(p_target_player), ''), now() + make_interval(secs => p_duration_seconds), v_chaos >= 100)
  returning * into v_poll;
  return v_poll;
end;
$$;

create or replace function public.cast_poll_vote(
  p_poll_id uuid,
  p_voter_id text,
  p_option public.poll_option_key
) returns public.votes
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll public.polls;
  v_vote public.votes;
begin
  if p_option not in ('A', 'B') then raise exception 'invalid_option'; end if;
  select * into v_poll from public.polls where id = p_poll_id for update;
  if not found or v_poll.status <> 'active' or v_poll.ends_at <= now() then
    raise exception 'poll_not_active';
  end if;

  insert into public.votes (poll_id, voter_id, option)
  values (p_poll_id, p_voter_id, p_option)
  on conflict (poll_id, voter_id) do nothing
  returning * into v_vote;
  if not found then raise exception 'already_voted'; end if;
  return v_vote;
end;
$$;

create or replace function public.resolve_poll(p_poll_id uuid)
returns public.polls
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_poll public.polls;
  v_a integer;
  v_b integer;
  v_winner public.poll_option_key;
  v_tie boolean;
begin
  select * into v_poll from public.polls where id = p_poll_id for update;
  if not found then raise exception 'poll_not_found'; end if;
  if v_poll.status <> 'active' then return v_poll; end if;
  if v_poll.ends_at > now() then raise exception 'poll_not_expired'; end if;

  select count(*) filter (where option = 'A'), count(*) filter (where option = 'B')
    into v_a, v_b from public.votes where poll_id = p_poll_id;
  v_tie := v_a = v_b;
  if v_tie then
    v_winner := case when random() < 0.5 then 'A'::public.poll_option_key else 'B'::public.poll_option_key end;
  else
    v_winner := case when v_a > v_b then 'A'::public.poll_option_key else 'B'::public.poll_option_key end;
  end if;

  update public.polls set status = 'completed', winner = v_winner, tie_break = v_tie, completed_at = now()
    where id = p_poll_id returning * into v_poll;
  update public.chaos_meter set value = least(100, value + 10) where id = 1;
  return v_poll;
end;
$$;

create or replace function public.reset_poll_dashboard()
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.polls where status = 'completed';
  update public.chaos_meter set value = 0 where id = 1;
  if not found then raise exception 'chaos_meter_not_initialized'; end if;
  return true;
end;
$$;

revoke all on function public.start_poll(jsonb, jsonb, integer, text) from public, anon, authenticated;
revoke all on function public.cast_poll_vote(uuid, text, public.poll_option_key) from public, anon, authenticated;
revoke all on function public.resolve_poll(uuid) from public, anon, authenticated;
revoke all on function public.reset_poll_dashboard() from public, anon, authenticated;
grant execute on function public.start_poll(jsonb, jsonb, integer, text) to service_role;
grant execute on function public.cast_poll_vote(uuid, text, public.poll_option_key) to service_role;
grant execute on function public.resolve_poll(uuid) to service_role;
grant execute on function public.reset_poll_dashboard() to service_role;

alter publication supabase_realtime add table public.polls;
alter publication supabase_realtime add table public.votes;
