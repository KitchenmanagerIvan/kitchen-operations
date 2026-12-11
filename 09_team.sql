-- 09 · Team tasks: one task can be given to several people.
-- Everyone in the team sees it as their own; the first one who taps Start does it.
-- Safe to run more than once.

alter table public.tasks add column if not exists team uuid[];

-- Read: team members see the task
drop policy if exists tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (public.is_admin() or public.is_reporter() or (public.is_active() and (
         assignee = auth.uid() or worker = auth.uid() or partner = auth.uid() or helper = auth.uid()
         or auth.uid() = any(coalesce(team, '{}'))
         or (assignee is null and worker is null))));

-- Update: team members may start / finish it
drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_admin() or (public.is_active() and (
         assignee = auth.uid() or worker = auth.uid() or partner = auth.uid()
         or auth.uid() = any(coalesce(team, '{}'))
         or (assignee is null and worker is null))))
  with check (public.is_active());

create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  op_fields text[] := array['status','segments','started_at','finished_at','minutes','done_qty','worker','partner','partner_status','op_note','photos','help_status','help_note','help_at'];
  in_team boolean := me = any(coalesce(old.team, '{}'));
begin
  if me is null or public.is_admin() then return new; end if;   -- SQL Editor, admins
  if old.date not between public.kitchen_today() - 1 and public.kitchen_today() + 1 then
    raise exception 'Other days are view only';
  end if;
  if (to_jsonb(new) - op_fields) is distinct from (to_jsonb(old) - op_fields) then
    raise exception 'Only admins can change task details';
  end if;
  -- the "done with" person may only confirm or decline
  if old.partner = me and old.assignee is distinct from me and old.worker is distinct from me and not in_team then
    if (to_jsonb(new) - 'partner_status') is distinct from (to_jsonb(old) - 'partner_status')
       or new.partner_status not in ('accepted','declined') then
      raise exception 'You can only confirm or decline this task';
    end if;
    return new;
  end if;
  if not (old.assignee = me or old.worker = me or in_team or (old.assignee is null and old.worker is null)) then
    raise exception 'This task belongs to someone else';
  end if;
  -- team task already started by a colleague: hands off
  if in_team and old.assignee is distinct from me and old.worker is not null and old.worker <> me then
    raise exception 'Someone in your team is already doing this task';
  end if;
  if new.worker is distinct from old.worker and new.worker is distinct from me
     and not (old.worker = me and new.worker is null) then
    raise exception 'You can only tick tasks for yourself';
  end if;
  if new.partner = me then raise exception 'You cannot pick yourself as partner'; end if;
  if new.help_status is distinct from old.help_status and new.help_status is distinct from 'open' then
    raise exception 'Only the manager can answer a help request';
  end if;
  if new.partner_status is distinct from old.partner_status and new.partner_status in ('accepted','declined') then
    raise exception 'Only the other person can confirm';
  end if;
  return new;
end $$;
