-- =====================================================================
--  Kitchen Operations · 07 · REPORT ACCESS (e.g. Valentine for inventory)
--  A person with "Report" ticked can read the whole prep (planned + done)
--  of every day, but cannot change anything. Safe to run again.
-- =====================================================================
alter table public.profiles add column if not exists can_report boolean not null default false;

create or replace function public.is_reporter() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (is_admin or can_report) from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.is_reporter() from public, anon;
grant execute on function public.is_reporter() to authenticated;

drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.is_admin() or public.is_reporter() or (public.is_active() and (
         assignee = auth.uid() or worker = auth.uid() or partner = auth.uid() or helper = auth.uid() or (assignee is null and worker is null))));
