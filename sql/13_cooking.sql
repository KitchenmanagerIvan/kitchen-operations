-- =====================================================================
--  Kitchen Operations · 13 · COOKING (night plan + cooking mixes)
--  Night plan: time slots, colour per ingredient, cook ticks "brought / done"
--  Mixes: dish letter + ingredients; a core temperature for EVERY tray (min 75 °C)
--  Safe to run again.
-- =====================================================================

create table if not exists public.cook_lines (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,               -- date of the 04:00 morning
  slot       text not null default '',    -- "00:15-01:00"
  slot_end   time,                        -- 01:00 → after this the manager is told what is missing
  sort       int  not null default 0,
  kind       text not null default 'line' check (kind in ('line','header')),
  item       text not null,
  qty        numeric,
  unit       text not null default '',
  instr      text not null default '',
  cat        text not null default 'veg',
  status     text not null default 'todo' check (status in ('todo','done')),
  done_qty   numeric,
  done_by    uuid references public.profiles(id),
  done_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists cook_lines_date_idx on public.cook_lines(date);

create table if not exists public.cook_mixes (
  id          uuid primary key default gen_random_uuid(),
  date        date not null,
  sort        int  not null default 0,
  letter      text not null default '',
  name        text not null,
  ingredients jsonb not null default '[]',   -- [{name, qty, unit}]
  instr       text not null default '',
  status      text not null default 'todo' check (status in ('todo','done')),
  done_by     uuid references public.profiles(id),
  done_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists cook_mixes_date_idx on public.cook_mixes(date);

-- One row per tray measurement (a tray measured again = a new row, the newest counts)
create table if not exists public.cook_temps (
  id      uuid primary key default gen_random_uuid(),   -- made on the phone, so offline saves never double
  mix_id  uuid not null references public.cook_mixes(id) on delete cascade,
  tray    int  not null,
  temp    numeric not null check (temp between -30 and 150),
  by_id   uuid references public.profiles(id) default auth.uid(),
  at      timestamptz not null default now()
);
create index if not exists cook_temps_mix_idx on public.cook_temps(mix_id);

-- Colour the manager chose for an ingredient – remembered for next time
create table if not exists public.cook_cats (
  name text primary key,
  cat  text not null
);

alter table public.cook_lines enable row level security;
alter table public.cook_mixes enable row level security;
alter table public.cook_temps enable row level security;
alter table public.cook_cats  enable row level security;

do $$ declare t text; begin
  foreach t in array array['cook_lines','cook_mixes','cook_temps','cook_cats'] loop
    execute format('drop policy if exists %1$s_read on public.%1$s', t);
    execute format('drop policy if exists %1$s_admin on public.%1$s', t);
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (public.is_active())', t);
    execute format('create policy %1$s_admin on public.%1$s for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
    execute format('grant select, insert, update, delete on public.%1$s to authenticated', t);
    execute format('revoke all on public.%1$s from anon', t);
  end loop;
end $$;

-- The team: tick lines / mixes, and add tray temperatures
drop policy if exists cook_lines_team on public.cook_lines;
create policy cook_lines_team on public.cook_lines for update to authenticated using (public.is_active()) with check (public.is_active());
drop policy if exists cook_mixes_team on public.cook_mixes;
create policy cook_mixes_team on public.cook_mixes for update to authenticated using (public.is_active()) with check (public.is_active());
drop policy if exists cook_temps_team on public.cook_temps;
create policy cook_temps_team on public.cook_temps for insert to authenticated with check (public.is_active() and by_id = auth.uid());

-- …but only the tick fields, never the plan itself
create or replace function public.guard_cook() returns trigger
language plpgsql security definer set search_path = public as $$
declare ok text[] := array['status','done_qty','done_by','done_at'];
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
drop trigger if exists guard_cook_lines on public.cook_lines;
create trigger guard_cook_lines before update on public.cook_lines for each row execute function public.guard_cook();
drop trigger if exists guard_cook_mixes on public.cook_mixes;
create trigger guard_cook_mixes before update on public.cook_mixes for each row execute function public.guard_cook();

-- refresh the API so the app sees the new tables right away
notify pgrst, 'reload schema';
