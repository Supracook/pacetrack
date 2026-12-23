-- For the web version: every account gets its own row and can reach only that row.
-- Add yourself in Authentication → Users first, then run this once, before anyone else signs up:
-- the projects already saved from the computer (row 'main') go to that one account.
alter table public.focus_state add column if not exists owner uuid unique default auth.uid() references auth.users (id) on delete cascade;
alter table public.focus_state alter column id set default gen_random_uuid()::text;

do $$ begin
  if exists (select 1 from public.focus_state where id = 'main' and owner is null) then
    if (select count(*) from auth.users) <> 1 then raise exception 'Expected exactly one user, found %', (select count(*) from auth.users); end if;
    update public.focus_state set owner = (select id from auth.users) where id = 'main';
  end if;
end $$;

-- one account can't fill the database
alter table public.focus_state drop constraint if exists projects_size;
alter table public.focus_state add constraint projects_size check (jsonb_typeof(projects) = 'array' and octet_length(projects::text) < 3000000);

drop policy if exists "owner reads" on public.focus_state;
drop policy if exists "owner adds" on public.focus_state;
drop policy if exists "owner updates" on public.focus_state;
create policy "owner reads" on public.focus_state for select to authenticated using (owner = (select auth.uid()));
create policy "owner adds" on public.focus_state for insert to authenticated with check (owner = (select auth.uid()));
create policy "owner updates" on public.focus_state for update to authenticated using (owner = (select auth.uid())) with check (owner = (select auth.uid()));

grant select on public.focus_state to authenticated;
grant insert (rev, projects), update (rev, projects, updated_at) on public.focus_state to authenticated;
