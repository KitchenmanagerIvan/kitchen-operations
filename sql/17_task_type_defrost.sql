-- 17 · Task type Defrost. Safe to run again.
alter table public.tasks     drop constraint if exists tasks_action_check;
alter table public.tasks     add  constraint tasks_action_check     check (action in ('cut','cook','dressing','pcs','task','tray','assemble','clean','vacuum','boil','open','defrost'));
alter table public.recurring drop constraint if exists recurring_action_check;
alter table public.recurring add  constraint recurring_action_check check (action in ('cut','cook','dressing','pcs','task','tray','assemble','clean','vacuum','boil','open','defrost'));
notify pgrst, 'reload schema';
