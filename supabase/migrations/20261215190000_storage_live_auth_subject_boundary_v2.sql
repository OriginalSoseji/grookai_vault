-- Forward candidate: an already-issued JWT must not restore a deleted account's
-- Storage objects. Existing permissive policies, service-role behavior and
-- anonymous public-object reads remain governed by their existing rules.
create or replace function public.storage_current_subject_active_v1()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from auth.users as account
    where account.id = auth.uid() and account.deleted_at is null
  );
$function$;

revoke all on function public.storage_current_subject_active_v1() from public;
revoke all on function public.storage_current_subject_active_v1() from anon;
grant execute on function public.storage_current_subject_active_v1() to authenticated;

-- Restrictive policies combine with AND, preserving every existing bucket/path
-- permission. Reapplication only replaces this candidate's own named policy.
drop policy if exists storage_live_auth_subject_boundary_v1 on storage.objects;
create policy storage_live_auth_subject_boundary_v1
on storage.objects
as restrictive
for all
to authenticated
using ((select public.storage_current_subject_active_v1()))
with check ((select public.storage_current_subject_active_v1()));

-- Serialize authenticated object writes with deletion of the Auth subject.
-- Ordinary reads retain the stable predicate and work in read-only transactions.
create or replace function public.storage_lock_current_subject_active_v1()
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $function$
begin
  perform 1 from auth.users as account
  where account.id = auth.uid() and account.deleted_at is null
  for key share;
  return found;
end;
$function$;
revoke all on function public.storage_lock_current_subject_active_v1() from public;
revoke all on function public.storage_lock_current_subject_active_v1() from anon;
grant execute on function public.storage_lock_current_subject_active_v1() to authenticated;

drop policy if exists storage_live_auth_subject_insert_v1 on storage.objects;
create policy storage_live_auth_subject_insert_v1 on storage.objects
as restrictive for insert to authenticated
with check ((select public.storage_lock_current_subject_active_v1()));

drop policy if exists storage_live_auth_subject_update_v1 on storage.objects;
create policy storage_live_auth_subject_update_v1 on storage.objects
as restrictive for update to authenticated
using ((select public.storage_lock_current_subject_active_v1()))
with check ((select public.storage_lock_current_subject_active_v1()));

drop policy if exists storage_live_auth_subject_delete_v1 on storage.objects;
create policy storage_live_auth_subject_delete_v1 on storage.objects
as restrictive for delete to authenticated
using ((select public.storage_lock_current_subject_active_v1()));
