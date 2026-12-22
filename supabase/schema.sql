-- Run once in Supabase: SQL Editor → New query → Run
create table if not exists public.focus_state (
  id text primary key,
  rev integer not null default 0,
  projects jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Only the secret key (used by the local server) can read or write.
alter table public.focus_state enable row level security;
revoke all on public.focus_state from anon, authenticated;
grant select, insert, update on public.focus_state to service_role;
