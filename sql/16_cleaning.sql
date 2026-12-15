-- 16 · Cleaning assignments (areas A–E, weekly / monthly / special cleaning). Safe to run again.
alter table public.tasks drop constraint if exists tasks_area_chk;
alter table public.tasks add  constraint tasks_area_chk check (area in ('prep','catering','cleaning'));
notify pgrst, 'reload schema';
