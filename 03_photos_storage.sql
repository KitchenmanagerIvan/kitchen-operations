-- =====================================================================
--  Prep Tracker · 03 · PHOTO STORAGE (private bucket)
--  Run after 02. Photos are only visible to active team members.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-photos', 'task-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "task photos read"   on storage.objects;
drop policy if exists "task photos upload" on storage.objects;
drop policy if exists "task photos delete" on storage.objects;
create policy "task photos read"   on storage.objects for select to authenticated using (bucket_id = 'task-photos' and public.is_active());
create policy "task photos upload" on storage.objects for insert to authenticated with check (bucket_id = 'task-photos' and public.is_active());
create policy "task photos delete" on storage.objects for delete to authenticated using (bucket_id = 'task-photos' and public.is_admin());
