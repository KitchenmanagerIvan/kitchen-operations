-- =====================================================================
--  Prep Tracker · 02 · SECURITY RULES (Row Level Security)
--  Run after 01. Safe to run again.
--  - Inactive accounts see nothing.
--  - Operators see only their own tasks (+ tasks open to anyone) and only change their own ticks/notes/photos.
--  - Team progress, times and week check: admins only.
--  - Only admins manage tasks, repeating tasks, people and messages, and answer help requests.
--  - Nobody can make themselves admin.
-- =====================================================================

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false)
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and is_admin from public.profiles where id = auth.uid()), false)
$$;
-- The kitchen's "today" (Munich time).
create or replace function public.kitchen_today() returns date
language sql stable as $$ select (now() at time zone 'Europe/Berlin')::date $$;

alter table public.profiles       enable row level security;
alter table public.tasks          enable row level security;
alter table public.recurring      enable row level security;
alter table public.messages       enable row level security;
alter table public.handovers      enable row level security;
alter table public.dressing_names enable row level security;
alter table public.push_subscriptions enable row level security;

-- ---------- profiles ----------
drop policy if exists profiles_read  on public.profiles;
drop policy if exists profiles_admin on public.profiles;
create policy profiles_read  on public.profiles for select to authenticated using (id = auth.uid() or public.is_active());
create policy profiles_admin on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());
-- (no insert/delete policies: profiles are made by the login trigger; delete users in Authentication)

-- An admin can't remove their own admin role or deactivate themselves by mistake.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;  -- SQL Editor / service
  if new.id = auth.uid() and (new.is_admin is distinct from old.is_admin or new.active is distinct from old.active) then
    raise exception 'You cannot change your own admin or active status';
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'Email and id can only be changed in Authentication';
  end if;
  return new;
end $$;
drop trigger if exists a_guard_profile on public.profiles;
create trigger a_guard_profile before update on public.profiles for each row execute function public.guard_profile();

-- ---------- tasks ----------
drop policy if exists tasks_read   on public.tasks;
drop policy if exists tasks_insert on public.tasks;
drop policy if exists tasks_update on public.tasks;
drop policy if exists tasks_delete on public.tasks;
-- Operators only see their own tasks (assigned, done by them, done with them, helping) and tasks open to anyone.
-- The team's progress, times and the week check are for admins only.
create policy tasks_read   on public.tasks for select to authenticated
  using (public.is_admin() or (public.is_active() and (
         assignee = auth.uid() or worker = auth.uid() or partner = auth.uid() or helper = auth.uid() or (assignee is null and worker is null))));
create policy tasks_insert on public.tasks for insert to authenticated with check (public.is_admin());
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_admin());
create policy tasks_update on public.tasks for update to authenticated
  using (public.is_admin() or (public.is_active() and (
         assignee = auth.uid() or worker = auth.uid() or partner = auth.uid() or (assignee is null and worker is null))))
  with check (public.is_active());

-- Fine-grained check for operators: which fields they may change.
create or replace function public.guard_task() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  op_fields text[] := array['status','segments','started_at','finished_at','minutes','done_qty','worker','partner','partner_status','op_note','photos','help_status','help_note','help_at'];
begin
  if me is null or public.is_admin() then return new; end if;   -- SQL Editor, Notion sync, admins
  if old.date not between public.kitchen_today() - 1 and public.kitchen_today() + 1 then
    raise exception 'Other days are view only';
  end if;
  if (to_jsonb(new) - op_fields) is distinct from (to_jsonb(old) - op_fields) then
    raise exception 'Only admins can change task details';
  end if;
  -- the "done with" person may only confirm or decline
  if old.partner = me and old.assignee is distinct from me and old.worker is distinct from me then
    if (to_jsonb(new) - 'partner_status') is distinct from (to_jsonb(old) - 'partner_status')
       or new.partner_status not in ('accepted','declined') then
      raise exception 'You can only confirm or decline this task';
    end if;
    return new;
  end if;
  if not (old.assignee = me or old.worker = me or (old.assignee is null and old.worker is null)) then
    raise exception 'This task belongs to someone else';
  end if;
  if new.worker is distinct from old.worker and new.worker is distinct from me
     and not (old.worker = me and new.worker is null) then
    raise exception 'You can only tick tasks for yourself';
  end if;
  if new.partner = me then raise exception 'You cannot pick yourself as partner'; end if;
  -- operators can only ASK for help; the manager decides who helps
  if new.help_status is distinct from old.help_status and new.help_status is distinct from 'open' then
    raise exception 'Only the manager can answer a help request';
  end if;
  if new.partner_status is distinct from old.partner_status and new.partner_status in ('accepted','declined') then
    raise exception 'Only the other person can confirm';
  end if;
  return new;
end $$;
drop trigger if exists a_guard_task on public.tasks;
create trigger a_guard_task before update on public.tasks for each row execute function public.guard_task();

-- Finished dressings are queued for the Notion stock log.
create or replace function public.flag_dressing() returns trigger
language plpgsql as $$
begin
  if new.action = 'dressing' and new.status = 'done'
     and (old.status is distinct from 'done' or new.done_qty is distinct from old.done_qty) then
    new.synced := false; new.sync_error := null;
  end if;
  return new;
end $$;
drop trigger if exists b_flag_dressing on public.tasks;
create trigger b_flag_dressing before update on public.tasks for each row execute function public.flag_dressing();

-- ---------- repeating tasks ----------
drop policy if exists recurring_read  on public.recurring;
drop policy if exists recurring_admin on public.recurring;
create policy recurring_read  on public.recurring for select to authenticated using (public.is_active());
create policy recurring_admin on public.recurring for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Adds a day's repeating tasks once (any active user may trigger it; it never duplicates).
create or replace function public.ensure_recurring(d date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_active() then raise exception 'Not allowed'; end if;
  if d < public.kitchen_today() - 1 then return 0; end if;
  insert into public.tasks (date, sort, item, qty, unit, action, assignee, note, urgent, ready_by, recurring_id)
  select d, r.sort, r.item, r.qty, r.unit, r.action, r.assignee, r.note, r.urgent, r.ready_by, r.id
  from public.recurring r
  where r.active and r.deleted_at is null and extract(dow from d)::int = any(r.days)
  on conflict (date, recurring_id) where recurring_id is not null do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ensure_recurring(date) from public, anon;
grant execute on function public.ensure_recurring(date) to authenticated;

-- ---------- messages ----------
drop policy if exists messages_read  on public.messages;
drop policy if exists messages_admin on public.messages;
create policy messages_read  on public.messages for select to authenticated using (public.is_active());
create policy messages_admin on public.messages for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- handovers ----------
drop policy if exists handovers_read   on public.handovers;
drop policy if exists handovers_write  on public.handovers;
drop policy if exists handovers_delete on public.handovers;
create policy handovers_read   on public.handovers for select to authenticated using (public.is_active());
create policy handovers_write  on public.handovers for insert to authenticated with check (public.is_active() and author = auth.uid());
create policy handovers_delete on public.handovers for delete to authenticated using (public.is_admin());

-- ---------- dressing names ----------
drop policy if exists dressing_read  on public.dressing_names;
drop policy if exists dressing_admin on public.dressing_names;
create policy dressing_read  on public.dressing_names for select to authenticated using (public.is_active());
create policy dressing_admin on public.dressing_names for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- phone notifications: each person manages only their own phones ----------
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_active());

-- Access for signed-in users (new Supabase projects don't grant it automatically).
-- The policies above still decide what each person can see or change.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant execute on function public.is_active(), public.is_admin(), public.kitchen_today(), public.ensure_recurring(date) to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- Nothing at all for visitors who are not signed in.
revoke all on public.profiles, public.tasks, public.recurring, public.messages, public.handovers, public.dressing_names, public.push_subscriptions from anon;
