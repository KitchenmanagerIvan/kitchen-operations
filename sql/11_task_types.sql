-- 11 · Two new task types: Trays and Assemble. Safe to run again.
alter table public.tasks     drop constraint if exists tasks_action_check;
alter table public.tasks     add  constraint tasks_action_check     check (action in ('cut','cook','dressing','pcs','task','tray','assemble'));
alter table public.recurring drop constraint if exists recurring_action_check;
alter table public.recurring add  constraint recurring_action_check check (action in ('cut','cook','dressing','pcs','task','tray','assemble'));
