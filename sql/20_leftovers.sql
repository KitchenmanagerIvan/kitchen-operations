-- 20 · Leftovers first: the operator enters the leftover of each assigned ingredient,
--       the app takes it off the requirement and the task becomes the real prep.
--       Safe to run more than once.

alter table public.tasks add column if not exists need_qty    numeric;      -- requirement as pasted
alter table public.tasks add column if not exists left_qty    numeric;      -- leftover entered by the operator
alter table public.tasks add column if not exists left_status text;         -- 'ask' = waiting for leftovers, 'done' = entered
alter table public.tasks add column if not exists left_by     uuid references public.profiles(id);
alter table public.tasks add column if not exists left_at     timestamptz;
alter table public.tasks drop constraint if exists tasks_left_status_chk;
alter table public.tasks add constraint tasks_left_status_chk check (left_status is null or left_status in ('ask','done'));

create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  op_fields text[] := array['status','segments','started_at','finished_at','minutes','done_qty','worker','partner','partner_status','op_note','photos','help_status','help_note','help_at'];
  in_team boolean := me = any(coalesce(old.team, '{}'));
begin
  -- set_leftover() below changes qty on purpose
  if current_setting('app.leftover', true) = '1' then return new; end if;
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

-- The operator (or anyone, for open tasks) enters the leftover → qty = requirement − leftover
create or replace function public.set_leftover(p_task uuid, p_left numeric)
returns numeric language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  t  public.tasks;
  q  numeric;
begin
  if me is null or not public.is_active() then raise exception 'Account not active'; end if;
  if p_left is null or p_left < 0 then raise exception 'Leftover must be 0 or more'; end if;
  select * into t from public.tasks where id = p_task for update;
  if not found then raise exception 'Task not found'; end if;
  if not public.is_admin() then
    if t.date not between public.kitchen_today() - 1 and public.kitchen_today() + 1 then raise exception 'Other days are view only'; end if;
    if coalesce(t.left_status,'') <> 'ask' then raise exception 'Leftovers for this task are already entered'; end if;
    if t.status <> 'todo' then raise exception 'This task is already started'; end if;
    if not (t.assignee = me or me = any(coalesce(t.team,'{}')) or (t.assignee is null and t.worker is null)) then
      raise exception 'This task belongs to someone else';
    end if;
  end if;
  q := greatest(coalesce(t.need_qty, t.qty, 0) - p_left, 0);
  perform set_config('app.leftover', '1', true);
  update public.tasks set
      need_qty = coalesce(t.need_qty, t.qty), left_qty = p_left, left_status = 'done', left_by = me, left_at = now(), qty = q,
      status      = case when q = 0 then 'done' else status end,
      done_qty    = case when q = 0 then 0 else done_qty end,
      finished_at = case when q = 0 then now() else finished_at end,
      worker      = case when q = 0 then me else worker end,
      op_note     = case when q = 0 then trim(both ' ' from coalesce(op_note,'') || ' Leftovers cover it – nothing to make.') else op_note end
    where id = p_task;
  perform set_config('app.leftover', '0', true);
  return q;
end $$;
revoke all on function public.set_leftover(uuid, numeric) from public;
grant execute on function public.set_leftover(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';
