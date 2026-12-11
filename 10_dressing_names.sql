-- =====================================================================
--  Kitchen Operations · 10 · ONE NAME PER DRESSING
--  "Peanut" and "Peanut dressing" are the same stock.
--  + manager can merge two names ("Orange vinagrett" → "Orange")
--  + a second count of the same dressing on the same day can be ADDED (other fridge)
--  Run after 05 and 06. Safe to run again.
-- =====================================================================

-- Names the manager merged: alias → main name
create table if not exists public.dressing_alias (
  alias      text primary key,
  into_name  text not null,
  created_at timestamptz not null default now()
);
alter table public.dressing_alias enable row level security;
drop policy if exists dressing_alias_read on public.dressing_alias;
drop policy if exists dressing_alias_admin on public.dressing_alias;
create policy dressing_alias_read  on public.dressing_alias for select to authenticated using (public.is_active());
create policy dressing_alias_admin on public.dressing_alias for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.dressing_alias to authenticated;
revoke all on public.dressing_alias from anon;

-- Basic key: lower case, single spaces, without the word "dressing"
create or replace function public.dressing_base(t text) returns text
language sql immutable as $$
  select coalesce(nullif(btrim(regexp_replace(regexp_replace(lower(coalesce(t,'')), '\mdressings?\M', ' ', 'g'), '\s+', ' ', 'g')), ''),
                  btrim(regexp_replace(lower(coalesce(t,'')), '\s+', ' ', 'g')))
$$;
-- Final key: basic key, then the manager's merges
create or replace function public.dressing_key(t text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select into_name from public.dressing_alias where alias = public.dressing_base(t)), public.dressing_base(t))
$$;

-- Finished dressing task → stock, under the common name
create or replace function public.sync_dressing_move() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    delete from public.dressing_moves where task_id = old.id; return old;
  end if;
  if new.action = 'dressing' and new.status = 'done' and new.deleted_at is null and coalesce(new.done_qty,0) > 0 then
    insert into public.dressing_moves (date, name, label, kind, qty, task_id, created_by)
    values (new.date, public.dressing_key(new.item), trim(new.item), 'produced', new.done_qty, new.id, coalesce(new.worker, auth.uid()))
    on conflict (task_id) do update set date = excluded.date, name = excluded.name, label = excluded.label, qty = excluded.qty;
  else
    delete from public.dressing_moves where task_id = new.id;
  end if;
  return new;
end $$;

-- Count: p_add = true → added to the count already made today (another fridge / shelf)
drop function if exists public.add_dressing_count(text, numeric, date);
create or replace function public.add_dressing_count(p_label text, p_qty numeric, p_date date default null, p_add boolean default false) returns numeric
language plpgsql security definer set search_path = public as $$
declare n text := public.dressing_key(p_label);
        d date := coalesce(p_date, public.kitchen_today());
        prev public.dressing_moves;
        exp numeric;
begin
  if not public.is_active() then raise exception 'Not allowed'; end if;
  if n = '' or p_qty is null or p_qty < 0 then raise exception 'Choose a dressing and a number of cups'; end if;
  if d not between public.kitchen_today() - 1 and public.kitchen_today() then raise exception 'Counts can only be saved for today'; end if;
  if p_add then
    select * into prev from public.dressing_moves where name = n and kind = 'count' and date = d order by created_at desc limit 1;
    if found then
      update public.dressing_moves set qty = prev.qty + p_qty where id = prev.id;
      return prev.expected;
    end if;
  end if;
  exp := public.dressing_stock(n, d);
  insert into public.dressing_moves (date, name, label, kind, qty, expected, created_by)
  values (d, n, trim(p_label), 'count', p_qty, exp, auth.uid());
  return exp;
end $$;

-- What was already counted today (so the phone can offer "add" or "replace")
create or replace function public.dressing_counted_today() returns table (name text, qty numeric, at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct on (name) name, qty, created_at from public.dressing_moves
  where public.is_active() and kind = 'count' and date = public.kitchen_today()
  order by name, created_at desc
$$;

-- The list operators choose from: one line per dressing, newest spelling
create or replace function public.dressing_labels() returns table (name text, label text)
language sql stable security definer set search_path = public as $$
  select x.name, x.label from (
    select distinct on (name) name, label from public.dressing_moves where public.is_active() and name not like '\_\_%' order by name, created_at desc
  ) x
  union
  select distinct public.dressing_key(d.name), initcap(public.dressing_key(d.name)) from public.dressing_names d
  where public.is_active() and not exists (select 1 from public.dressing_moves m where m.name = public.dressing_key(d.name))
  order by 2;
$$;

-- Manager: merge one name into another (all history moves over)
create or replace function public.merge_dressing(p_from text, p_into text) returns void
language plpgsql security definer set search_path = public as $$
declare f text := public.dressing_key(p_from); i text := public.dressing_key(p_into); lab text;
begin
  if not public.is_admin() then raise exception 'Only admins can merge dressings'; end if;
  if f = '' or i = '' or f = i then raise exception 'Choose two different dressings'; end if;
  select label into lab from public.dressing_moves where name = i order by created_at desc limit 1;
  insert into public.dressing_alias(alias, into_name) values (f, i) on conflict (alias) do update set into_name = excluded.into_name;
  update public.dressing_alias set into_name = i where into_name = f;
  update public.dressing_moves set name = i, label = coalesce(lab, label) where name = f;
  delete from public.dressing_names where name = f;
end $$;

revoke all on function public.add_dressing_count(text, numeric, date, boolean), public.dressing_counted_today(), public.dressing_labels(), public.merge_dressing(text, text), public.dressing_key(text) from public, anon;
grant execute on function public.add_dressing_count(text, numeric, date, boolean), public.dressing_counted_today(), public.dressing_labels(), public.merge_dressing(text, text), public.dressing_key(text) to authenticated;

-- Existing data → common names ("Peanut dressing" + "Peanut" = "peanut")
update public.dressing_moves set name = public.dressing_key(name) where name not like '\_\_%' and name <> public.dressing_key(name);
insert into public.dressing_names(name) select distinct public.dressing_key(name) from public.dressing_names on conflict do nothing;
delete from public.dressing_names where name <> public.dressing_key(name);
