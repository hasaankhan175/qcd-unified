-- ============================================================================
-- 0007 HARDENING + REALTIME
-- Every write to work/chat/profile tables goes through the functions above, so
-- direct table writes are revoked. Even a hand-crafted API call cannot, for
-- example, set started_at or change a role.
-- ============================================================================
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, public;
revoke all on all sequences in schema public from anon;

revoke insert, update, delete on work_orders, work_internal_notes, work_assignments, revisions,
  audit_logs, conversations, conversation_members, profiles from authenticated;
revoke update, delete on work_files, work_comments, messages from authenticated;
revoke insert, delete on notifications from authenticated;
revoke delete on departments, app_settings from authenticated;
revoke update on notifications from authenticated;
grant update (read) on notifications to authenticated;

grant execute on all functions in schema public to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;

-- Realtime (RLS is applied to every change event)
alter publication supabase_realtime add table work_orders, work_files, work_comments, revisions,
  work_assignments, notifications, messages;

-- Departments
insert into departments (name, code) values ('Vector Department','VECTOR'), ('Digitizing Department','DIGITIZING')
on conflict (name) do nothing;
