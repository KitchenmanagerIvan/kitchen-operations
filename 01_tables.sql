-- =====================================================================
--  Prep Tracker · 01 · TABLES
--  Supabase → SQL Editor → New query → paste ALL of this → Run.
--  Run the files in order: 01, 02, 03, then 04.
-- =====================================================================

-- People (one row per login). Created automatically when you add a user in Authentication.
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  name       text not null default '',
  initials   text not null default '',
  is_admin   boolean not null default false,
  active     boolean not null default false,   -- new accounts start inactive
  created_at timestamptz not null default now()
);

-- Prep items and tasks, one row per task per day.
create table if not exists public.tasks (
  id             uuid primary key default gen_random_uuid(),
  date           date not null,
  sort           integer not null default 0,
  item           text not null,
  qty            numeric not null default 0,
  unit           text not null default '',
  action         text not null default 'cut' check (action in ('cut','cook','dressing','pcs','task')),
  assignee       uuid references public.profiles(id) on delete set null,  -- planned person (null = anyone)
  worker         uuid references public.profiles(id) on delete set null,  -- who actually did it
  partner        uuid references public.profiles(id) on delete set null,  -- "done with"
  partner_status text check (partner_status in ('pending','accepted','declined')),
  status         text not null default 'todo' check (status in ('todo','doing','paused','done')),
  segments       jsonb not null default '[]'::jsonb,                       -- work periods [{s,e}] in ms
  started_at     timestamptz,
  finished_at    timestamptz,
  minutes        numeric,
  done_qty       numeric,
  note           text not null default '',   -- note from the manager
  op_note        text not null default '',   -- note from the operator
  photos         text[] not null default '{}',
  urgent         boolean not null default false,
  ready_by       time,
  recurring_id   uuid,
  deleted_at     timestamptz,                 -- delete keeps history
  synced         boolean,                     -- dressings: sent to Notion?
  sync_error     text,
  notion_date    date,
  help_status    text check (help_status in ('open','sent','closed')),  -- "ask for help"
  help_note      text not null default '',
  help_at        timestamptz,
  helper         uuid references public.profiles(id) on delete set null,
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now()
);
create index if not exists tasks_date_idx on public.tasks(date);
create index if not exists tasks_sync_idx on public.tasks(synced) where synced = false;
create unique index if not exists tasks_recurring_once on public.tasks(date, recurring_id) where recurring_id is not null;

-- Columns added later (safe to run on an existing database).
alter table public.tasks add column if not exists help_status text check (help_status in ('open','sent','closed'));
alter table public.tasks add column if not exists help_note   text not null default '';
alter table public.tasks add column if not exists help_at     timestamptz;
alter table public.tasks add column if not exists helper      uuid references public.profiles(id) on delete set null;

-- Repeating tasks (day tags). Switched off in the app for now (FEATURES.repeating in config.js).
create table if not exists public.recurring (
  id         uuid primary key default gen_random_uuid(),
  item       text not null,
  qty        numeric not null default 0,
  unit       text not null default '',
  action     text not null default 'task' check (action in ('cut','cook','dressing','pcs','task')),
  assignee   uuid references public.profiles(id) on delete set null,
  days       int[] not null default '{}',   -- 0 = Sunday … 6 = Saturday
  ready_by   time,
  urgent     boolean not null default false,
  note       text not null default '',
  sort       integer not null default 0,
  active     boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Team messages with a "show until" date.
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  body       text not null,
  show_until date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Handover notes for the next shift.
create table if not exists public.handovers (
  id         uuid primary key default gen_random_uuid(),
  date       date not null,
  body       text not null,
  author     uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Names the app recognises as dressings (counted in cups).
create table if not exists public.dressing_names (
  name text primary key
);

-- Phones that turned on notifications (one row per phone/browser).
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  device     text not null default '',
  created_at timestamptz not null default now()
);

-- New login → new inactive profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, split_part(coalesce(new.email,''), '@', 1))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles for users that already existed before this file was run.
insert into public.profiles (id, email, name)
select id, email, split_part(coalesce(email,''), '@', 1) from auth.users
on conflict (id) do nothing;

-- Live updates on phones.
do $$ begin alter publication supabase_realtime add table public.tasks;     exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.messages;  exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.handovers; exception when duplicate_object then null; end $$;
