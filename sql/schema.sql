-- Scroll Universe DB schema
-- Supabase SQL Editor에서 그대로 실행하세요.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  nickname text not null,
  goal_message text,
  daily_distance_limit_m numeric(10, 2) default 500,
  daily_time_limit_min integer default 60,
  streak_count integer not null default 0,
  last_streak_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  distance_m numeric(10, 2) default 0,
  scroll_meters numeric(10, 2) default 0,
  scroll_time_min numeric(10, 2) default 0,
  visualization_text text,
  mood_before text,
  mood_after text,
  mood_before_x numeric(5, 2),
  mood_before_y numeric(5, 2),
  mood_after_x numeric(5, 2),
  mood_after_y numeric(5, 2),
  likes_count integer not null default 0,
  is_shared boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.records(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_records_user_id on public.records(user_id);
create index if not exists idx_records_created_at on public.records(created_at desc);
create index if not exists idx_records_is_shared on public.records(is_shared);
create index if not exists idx_comments_record_id on public.comments(record_id);

alter table public.users enable row level security;
alter table public.records enable row level security;
alter table public.comments enable row level security;

drop policy if exists "public read users" on public.users;
create policy "public read users"
on public.users
for select
to anon, authenticated
using (true);

drop policy if exists "anon insert users" on public.users;
create policy "anon insert users"
on public.users
for insert
to anon, authenticated
with check (true);

drop policy if exists "owner update users" on public.users;
create policy "dev update users"
on public.users
for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "public read shared records" on public.records;
create policy "dev read records"
on public.records
for select
to anon, authenticated
using (true);

drop policy if exists "dev insert records" on public.records;
create policy "dev insert records"
on public.records
for insert
to anon, authenticated
with check (true);

drop policy if exists "dev update records" on public.records;
create policy "dev update records"
on public.records
for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "dev delete records" on public.records;
create policy "dev delete records"
on public.records
for delete
to anon, authenticated
using (true);

drop policy if exists "public read comments" on public.comments;
create policy "public read comments"
on public.comments
for select
to anon, authenticated
using (true);

drop policy if exists "dev insert comments" on public.comments;
create policy "dev insert comments"
on public.comments
for insert
to anon, authenticated
with check (true);

drop policy if exists "dev delete comments" on public.comments;
create policy "dev delete comments"
on public.comments
for delete
to anon, authenticated
using (true);
