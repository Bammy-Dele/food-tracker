-- Food tracker database. Paste all of this into Supabase > SQL Editor and press Run.
-- Safe to run again: it never deletes saved data.
create schema if not exists private;

create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null unique references auth.users(id) on delete cascade,
  code text not null unique default substr(replace(gen_random_uuid()::text,'-',''),1,12),
  created_at timestamptz not null default now());
create table if not exists public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan_id uuid not null references public.plans(id) on delete cascade);
create index if not exists members_plan on public.members(plan_id);
create table if not exists public.entries (
  plan_id uuid not null references public.plans(id) on delete cascade,
  key text not null, value jsonb,
  changed_at timestamptz not null, saved_at timestamptz not null default now(), saved_by uuid,
  primary key (plan_id, key));
-- Every version of every entry is kept here, so mistakes can be undone.
create table if not exists public.entry_history (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.plans(id) on delete cascade,
  key text not null, value jsonb, saved_at timestamptz not null default now(), saved_by uuid);
create index if not exists history_plan on public.entry_history(plan_id, key, id);

create or replace function private.my_plan_id() returns uuid
language sql stable security definer set search_path = '' as
$$ select plan_id from public.members where user_id = (select auth.uid()) $$;

create or replace function private.own_plan(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  insert into public.plans(owner) values (p_user) on conflict (owner) do nothing;
  select id into v from public.plans where owner = p_user;
  return v;
end $$;

create or replace function public.my_plan() returns json
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v uuid;
begin
  if u is null then raise exception 'Not signed in'; end if;
  insert into public.members(user_id, plan_id) values (u, private.own_plan(u)) on conflict (user_id) do nothing;
  select plan_id into v from public.members where user_id = u;
  return (select json_build_object('id', p.id, 'owner', p.owner = u,
    'code', case when p.owner = u then p.code end,
    'members', (select count(*) from public.members m where m.plan_id = p.id),
    'now', extract(epoch from clock_timestamp()) * 1000) from public.plans p where p.id = v);
end $$;

create or replace function public.save_entries(p_plan uuid, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null or p_plan is distinct from private.my_plan_id() then raise exception 'wrong_plan'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then raise exception 'Too many changes'; end if;
  with src as (
    select distinct on (i->>'k') i->>'k' as k, nullif(i->'v', 'null'::jsonb) as v,
      least(to_timestamp((i->>'t')::float8 / 1000), now()) as t
    from jsonb_array_elements(p_items) i
    where i->>'k' ~ '^[a-z][A-Za-z0-9_.-]{1,60}$' and coalesce(length(i->>'v'), 0) <= 1000
    order by i->>'k', (i->>'t')::float8 desc),
  up as (
    insert into public.entries as e (plan_id, key, value, changed_at, saved_at, saved_by)
    select p_plan, k, v, t, now(), auth.uid() from src
    on conflict (plan_id, key) do update
      set value = excluded.value, changed_at = excluded.changed_at, saved_at = now(), saved_by = excluded.saved_by
      where excluded.changed_at >= e.changed_at and e.value is distinct from excluded.value
    returning e.*),
  h as (insert into public.entry_history(plan_id, key, value, saved_by) select plan_id, key, value, saved_by from up returning 1)
  select count(*) into n from h;
  return n;
end $$;

create or replace function public.join_plan(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into v from public.plans where code = lower(trim(p_code));
  if v is null then raise exception 'That invite code does not work'; end if;
  perform private.own_plan(auth.uid());
  insert into public.members(user_id, plan_id) values (auth.uid(), v) on conflict (user_id) do update set plan_id = excluded.plan_id;
end $$;

create or replace function public.leave_plan() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.members set plan_id = private.own_plan(auth.uid()) where user_id = auth.uid();
end $$;

-- Removes everyone else from your plan and replaces the invite code.
create or replace function public.stop_sharing() returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid; m record;
begin
  select id into v from public.plans where owner = auth.uid();
  if v is null then raise exception 'Only the owner can do this'; end if;
  update public.plans set code = substr(replace(gen_random_uuid()::text,'-',''),1,12) where id = v;
  for m in select user_id from public.members where plan_id = v and user_id <> auth.uid() loop
    update public.members set plan_id = private.own_plan(m.user_id) where user_id = m.user_id;
  end loop;
end $$;

-- For the SQL Editor only: puts a person's current plan back to how it was at a past time.
--   select private.restore_plan('you@example.com', '2027-01-15 20:00+03');
create or replace function private.restore_plan(p_email text, p_at timestamptz) returns integer
language plpgsql security definer set search_path = '' as $$
declare v uuid; n integer;
begin
  select m.plan_id into v from public.members m join auth.users u on u.id = m.user_id where lower(u.email) = lower(p_email);
  if v is null then raise exception 'No plan found for that email'; end if;
  with old as (
    select e.key, (select h.value from public.entry_history h where h.plan_id = v and h.key = e.key and h.saved_at <= p_at order by h.id desc limit 1) as value
    from public.entries e where e.plan_id = v),
  up as (update public.entries e set value = old.value, changed_at = now(), saved_at = now(), saved_by = null
    from old where e.plan_id = v and e.key = old.key and e.value is distinct from old.value returning e.*),
  h as (insert into public.entry_history(plan_id, key, value) select plan_id, key, value from up returning 1)
  select count(*) into n from h;
  return n;
end $$;

-- Security: people can only read the plan they belong to, and only write through the functions above.
alter table public.plans enable row level security;
alter table public.members enable row level security;
alter table public.entries enable row level security;
alter table public.entry_history enable row level security;
drop policy if exists "read own plan" on public.entries;
create policy "read own plan" on public.entries for select to authenticated using (plan_id = (select private.my_plan_id()));
revoke all on public.plans, public.members, public.entries, public.entry_history from anon, authenticated;
grant select on public.entries to authenticated;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_plan_id() to authenticated;
revoke execute on function public.my_plan(), public.save_entries(uuid, jsonb), public.join_plan(text), public.leave_plan(), public.stop_sharing() from public, anon;
grant execute on function public.my_plan(), public.save_entries(uuid, jsonb), public.join_plan(text), public.leave_plan(), public.stop_sharing() to authenticated;

-- Live updates between devices.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists
    (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'entries')
  then alter publication supabase_realtime add table public.entries; end if;
end $$;
