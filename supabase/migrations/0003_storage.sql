-- ============================================================================
-- 0003 STORAGE — private buckets, signed-URL access, policy-enforced rules.
-- Object paths:  work-files/{work_id}/{category}/{file}
--                work-thumbnails/{work_id}/thumb.jpg
--                avatars/{profile_id}/{file}        (public bucket)
--                chat-attachments/{conversation_id}/{file}
-- ============================================================================
insert into storage.buckets (id, name, public) values
  ('work-files','work-files', false),
  ('work-thumbnails','work-thumbnails', false),
  ('avatars','avatars', true),
  ('chat-attachments','chat-attachments', false)
on conflict (id) do nothing;

create policy qcd_work_files_select on storage.objects for select to authenticated using (
  bucket_id = 'work-files'
  and private.can_read_work_file((storage.foldername(name))[1]::uuid, (storage.foldername(name))[2]::file_category));

create policy qcd_work_files_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'work-files'
  and private.can_upload_work_file((storage.foldername(name))[1]::uuid, (storage.foldername(name))[2]::file_category));

create policy qcd_thumbs_select on storage.objects for select to authenticated using (
  bucket_id = 'work-thumbnails' and private.can_access_work((storage.foldername(name))[1]::uuid));
create policy qcd_thumbs_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'work-thumbnails' and private.can_access_work((storage.foldername(name))[1]::uuid));
create policy qcd_thumbs_update on storage.objects for update to authenticated using (
  bucket_id = 'work-thumbnails' and private.can_access_work((storage.foldername(name))[1]::uuid));

create policy qcd_avatars_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = private.current_profile_id()::text or private.is_admin()));
create policy qcd_avatars_update on storage.objects for update to authenticated using (
  bucket_id = 'avatars'
  and ((storage.foldername(name))[1] = private.current_profile_id()::text or private.is_admin()));

create policy qcd_chat_select on storage.objects for select to authenticated using (
  bucket_id = 'chat-attachments' and private.is_conversation_member((storage.foldername(name))[1]::uuid));
create policy qcd_chat_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-attachments' and private.is_conversation_member((storage.foldername(name))[1]::uuid));
