-- Run this once in Supabase SQL Editor when you want cross-device cloud sync for MoDx Smart Study Platform.
-- Then add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel -> Settings -> Environment Variables.

create table if not exists public.modx_students (
  student_key text primary key,
  pin_hash text not null default '',
  profile jsonb not null default '{}'::jsonb,
  reviews jsonb not null default '[]'::jsonb,
  mastery jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.modx_students enable row level security;

create policy "Allow anon read write modx_students"
  on public.modx_students
  for all
  using (true)
  with check (true);
