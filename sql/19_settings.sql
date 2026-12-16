-- 19 · Small shared settings (e.g. this week's heat-to-eat dishes → Defrost). Safe to run again.
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
drop policy if exists settings_read  on public.app_settings;
drop policy if exists settings_write on public.app_settings;
create policy settings_read  on public.app_settings for select to authenticated using (public.is_active());
create policy settings_write on public.app_settings for all    to authenticated using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.app_settings to authenticated;
notify pgrst, 'reload schema';
