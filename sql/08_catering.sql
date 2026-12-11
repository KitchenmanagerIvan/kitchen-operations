-- =====================================================================
--  Kitchen Operations · 08 · CATERING
--  Recipes (pasted from Apicbase), caterings per company with deadline
--  and offer, and catering prep shown separately. Safe to run again.
-- =====================================================================

create table if not exists public.catering_recipes (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  photo        text,
  ingredients  jsonb not null default '[]',   -- [{name, code, net, gross, unit}] per portion
  allergens    text[] not null default '{}',
  tags         text[] not null default '{}',
  instructions text not null default '',
  deleted_at   timestamptz,
  created_by   uuid default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- One catering = one company, one deadline (day + time), optional offer file.
create table if not exists public.catering_events (
  id         uuid primary key default gen_random_uuid(),
  company    text not null,
  date       date not null,          -- day it must be ready
  ready_time time,                   -- time it must be ready
  offer      text,                   -- path of the offer (PDF / photo) in private storage
  offer_name text,
  note       text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists catering_events_date_idx on public.catering_events(date);

-- What goes in each catering: recipe × portions.
create table if not exists public.catering_items (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references public.catering_events(id) on delete cascade,
  recipe_id uuid not null references public.catering_recipes(id) on delete cascade,
  portions  numeric not null check (portions > 0),
  sort      integer not null default 0
);

-- Prep tasks belong to the normal prep or to catering (shown separately).
alter table public.tasks add column if not exists area text not null default 'prep';
do $$ begin
  alter table public.tasks add constraint tasks_area_chk check (area in ('prep','catering'));
exception when duplicate_object then null; end $$;

alter table public.catering_recipes enable row level security;
alter table public.catering_events  enable row level security;
alter table public.catering_items   enable row level security;
do $$ declare t text; begin
  foreach t in array array['catering_recipes','catering_events','catering_items'] loop
    execute format('drop policy if exists %I on public.%I', t||'_read', t);
    execute format('drop policy if exists %I on public.%I', t||'_admin', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_active())', t||'_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_admin', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Offers can be PDFs: allow PDF in the private file storage (max 10 MB).
update storage.buckets
set allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'], file_size_limit = 10485760
where id = 'task-photos';
