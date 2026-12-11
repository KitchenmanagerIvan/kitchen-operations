-- =====================================================================
--  Kitchen Operations · 06 · DRESSING COUNTS BY OPERATORS + DIFFERENCE
--  Run after 05. Safe to run again.
-- =====================================================================

-- What the stock should have been when a count was made (to see the difference).
alter table public.dressing_moves add column if not exists expected numeric;

-- Current stock of one dressing: last count + produced − used after it.
create or replace function public.dressing_stock(p_name text, p_upto date default null) returns numeric
language sql stable security definer set search_path = public as $$
  with lim as (select coalesce(p_upto, public.kitchen_today()) d),
  last as (select date, created_at, qty from public.dressing_moves, lim
           where name = p_name and kind = 'count' and date <= lim.d
           order by date desc, created_at desc limit 1)
  select coalesce((select qty from last), 0) + coalesce(sum(case m.kind when 'produced' then m.qty when 'used' then -m.qty else 0 end), 0)
  from public.dressing_moves m, lim
  where m.name = p_name and m.kind <> 'count' and m.date <= lim.d
    and (not exists (select 1 from last) or (m.date, m.created_at) > (select date, created_at from last));
$$;

-- Any active team member can save a real count; it stores the expected stock next to it.
create or replace function public.add_dressing_count(p_label text, p_qty numeric, p_date date default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare n text := lower(regexp_replace(trim(p_label), '\s+', ' ', 'g'));
        d date := coalesce(p_date, public.kitchen_today());
        exp numeric;
begin
  if not public.is_active() then raise exception 'Not allowed'; end if;
  if n = '' or p_qty is null or p_qty < 0 then raise exception 'Choose a dressing and a number of cups'; end if;
  if d not between public.kitchen_today() - 1 and public.kitchen_today() then raise exception 'Counts can only be saved for today'; end if;
  exp := public.dressing_stock(n, d);
  insert into public.dressing_moves (date, name, label, kind, qty, expected, created_by)
  values (d, n, trim(p_label), 'count', p_qty, exp, auth.uid());
  return exp;
end $$;

-- The list of dressings operators can choose from.
create or replace function public.dressing_labels() returns table (name text, label text)
language sql stable security definer set search_path = public as $$
  select x.name, x.label from (
    select distinct on (name) name, label from public.dressing_moves where public.is_active() and name not like '\_\_%' order by name, created_at desc
  ) x
  union
  select d.name, initcap(d.name) from public.dressing_names d
  where public.is_active() and not exists (select 1 from public.dressing_moves m where m.name = d.name)
  order by 2;
$$;

revoke all on function public.dressing_stock(text, date), public.add_dressing_count(text, numeric, date), public.dressing_labels() from public, anon;
grant execute on function public.dressing_stock(text, date), public.add_dressing_count(text, numeric, date), public.dressing_labels() to authenticated;
