-- Lets people delete their own account from Settings. Run once in Supabase: SQL Editor → New query → Run
-- The caller can only ever delete themselves, and only by passing their own email. Their projects go with the account.
-- With any other text it changes nothing and returns false: the app uses that to see whether this is installed.
create or replace function public.delete_account(confirm text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users where id = auth.uid() and lower(email) = lower(confirm);
  return found;
end $$;
revoke all on function public.delete_account(text) from public, anon;
grant execute on function public.delete_account(text) to authenticated;
