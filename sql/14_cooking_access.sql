-- =====================================================================
--  Kitchen Operations · 14 · WHO CAN OPEN COOKING
--  Only admins and the people the manager ticks ("can_cook") see or touch Cooking.
--  Run after 13. Safe to run again.
-- =====================================================================

alter table public.profiles add column if not exists can_cook boolean not null default false;

create or replace function public.can_cook() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active and (is_admin or can_cook))
$$;
revoke all on function public.can_cook() from public, anon;
grant execute on function public.can_cook() to authenticated;

-- read: only cooks + admins
do $$ declare t text; begin
  foreach t in array array['cook_lines','cook_mixes','cook_temps','cook_cats'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (public.can_cook())', t);
  end loop;
end $$;
-- tick / measure: only cooks + admins
drop policy if exists cook_lines_team on public.cook_lines;
create policy cook_lines_team on public.cook_lines for update to authenticated using (public.can_cook()) with check (public.can_cook());
drop policy if exists cook_mixes_team on public.cook_mixes;
create policy cook_mixes_team on public.cook_mixes for update to authenticated using (public.can_cook()) with check (public.can_cook());
drop policy if exists cook_temps_team on public.cook_temps;
create policy cook_temps_team on public.cook_temps for insert to authenticated with check (public.can_cook() and by_id = auth.uid());

-- nobody can give themselves access (or Report) – only an admin
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;  -- SQL Editor / service
  if new.id = auth.uid() and (new.is_admin is distinct from old.is_admin or new.active is distinct from old.active) then
    raise exception 'You cannot change your own admin or active status';
  end if;
  if not public.is_admin() and (new.can_cook is distinct from old.can_cook or new.can_report is distinct from old.can_report) then
    raise exception 'Only the manager can give access';
  end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'Email and id can only be changed in Authentication';
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
