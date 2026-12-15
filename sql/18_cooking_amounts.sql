-- 18 · Cooking: the cook can change the amount of a mix (the app scales the other ingredients).
--      The real amounts are kept in cook_mixes.actual; the plan stays as it was. Safe to run again.
alter table public.cook_mixes add column if not exists actual jsonb;

-- the cook may set "actual" too (still never the plan itself)
create or replace function public.guard_cook() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok text[] := array['status','done_qty','done_by','done_at','actual'];
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if (to_jsonb(new) - ok) is distinct from (to_jsonb(old) - ok) then
    raise exception 'Only the manager can change the cooking plan';
  end if;
  if new.status = 'done' then new.done_by := coalesce(new.done_by, auth.uid()); end if;
  if new.done_by is distinct from old.done_by and new.done_by is not null and new.done_by <> auth.uid() then
    raise exception 'You can only tick for yourself';
  end if;
  if tg_table_name = 'cook_mixes' and new.status = 'done' and old.status <> 'done' then
    -- every tray measured, every tray at 75 °C or more
    if not exists (select 1 from public.cook_temps where mix_id = new.id) then
      raise exception 'Measure the temperature of every tray first';
    end if;
    if exists (select 1 from (select distinct on (tray) temp from public.cook_temps where mix_id = new.id order by tray, at desc) x where x.temp < 75) then
      raise exception 'A tray is under 75 °C – keep cooking and measure again';
    end if;
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
