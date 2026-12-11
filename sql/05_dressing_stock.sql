-- =====================================================================
--  Kitchen Operations · 05 · DRESSING STOCK (inside the app, no Notion)
--  Run once in Supabase → SQL Editor. Safe to run again.
--  Stock = last count + cups produced − cups used (per dressing).
-- =====================================================================

create table if not exists public.dressing_moves (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,                 -- day it happens (production day / delivery day / count day)
  name       text not null,                 -- dressing, lower-case key, e.g. 'caesar dressing'
  label      text not null default '',      -- how it is written, e.g. 'Caesar dressing'
  kind       text not null check (kind in ('produced','used','count')),
  qty        numeric not null default 0,    -- cups
  task_id    uuid unique references public.tasks(id) on delete cascade,  -- produced: the finished task
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists dressing_moves_name_idx on public.dressing_moves(name, date);

alter table public.dressing_moves enable row level security;
drop policy if exists dressing_moves_admin on public.dressing_moves;
create policy dressing_moves_admin on public.dressing_moves for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.dressing_moves to authenticated;
grant all on public.dressing_moves to service_role;
revoke all on public.dressing_moves from anon;

-- Finished dressing task → cups go into stock automatically (and come out again on undo / reopen / delete).
create or replace function public.sync_dressing_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.dressing_moves where task_id = old.id; return old;
  end if;
  if new.action = 'dressing' and new.status = 'done' and new.deleted_at is null and coalesce(new.done_qty,0) > 0 then
    insert into public.dressing_moves (date, name, label, kind, qty, task_id, created_by)
    values (new.date, lower(trim(new.item)), trim(new.item), 'produced', new.done_qty, new.id, coalesce(new.worker, auth.uid()))
    on conflict (task_id) do update set date = excluded.date, name = excluded.name, label = excluded.label, qty = excluded.qty;
  else
    delete from public.dressing_moves where task_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists c_sync_dressing on public.tasks;
create trigger c_sync_dressing after insert or update or delete on public.tasks
  for each row execute function public.sync_dressing_move();

-- Dressings already finished before this file was run → into stock.
insert into public.dressing_moves (date, name, label, kind, qty, task_id, created_by)
select date, lower(trim(item)), trim(item), 'produced', done_qty, id, worker
from public.tasks
where action = 'dressing' and status = 'done' and deleted_at is null and coalesce(done_qty,0) > 0
on conflict (task_id) do nothing;
