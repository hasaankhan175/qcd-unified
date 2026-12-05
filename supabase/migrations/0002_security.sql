-- ============================================================================
-- 0002 SECURITY — private helper functions + Row Level Security.
-- Helpers are SECURITY DEFINER (no RLS recursion) and live in the `private`
-- schema, which PostgREST does not expose, so clients cannot call them.
-- ============================================================================

create or replace function private.current_profile_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where auth_user_id = auth.uid() and status = 'active' $$;

create or replace function private.current_role_name() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where auth_user_id = auth.uid() and status = 'active' $$;

create or replace function private.current_department_id() returns uuid
language sql stable security definer set search_path = public as $$
  select department_id from profiles where auth_user_id = auth.uid() and status = 'active' $$;

create or replace function private.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.current_role_name() = 'admin', false) $$;

create or replace function private.is_head() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.current_role_name() in ('head_vector','head_digitizing'), false) $$;

-- admin, or head of the work's department (works for deleted work too)
create or replace function private.manages_work(p_work_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select private.is_admin() or exists (
    select 1 from work_orders wo
    where wo.id = p_work_id and private.is_head() and wo.department_id = private.current_department_id()) $$;

-- full access to a work order's files/comments/revisions (never for deleted work, except managers)
create or replace function private.can_access_work(p_work_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select private.manages_work(p_work_id) or exists (
    select 1 from work_orders wo
    where wo.id = p_work_id and wo.deleted_at is null and wo.current_assignee = private.current_profile_id()) $$;

create or replace function private.was_assigned_to_work(p_work_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from work_assignments wa
    where wa.work_id = p_work_id and wa.assigned_to = private.current_profile_id()) $$;

-- THE source-file rule: assignees can read source files only after START WORKING
create or replace function private.can_read_work_file(p_work_id uuid, p_category file_category) returns boolean
language sql stable security definer set search_path = public as $$
  select private.manages_work(p_work_id) or exists (
    select 1 from work_orders wo
    where wo.id = p_work_id and wo.deleted_at is null
      and wo.current_assignee = private.current_profile_id()
      and (p_category <> 'source' or wo.started_at is not null)) $$;

create or replace function private.can_upload_work_file(p_work_id uuid, p_category file_category) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from work_orders wo
    where wo.id = p_work_id and wo.deleted_at is null and (
      private.is_admin()
      or (private.is_head() and wo.department_id = private.current_department_id()
          and wo.status not in ('success','cancelled','archived'))
      or (wo.current_assignee = private.current_profile_id() and wo.started_at is not null
          and wo.status = 'in_progress' and p_category in ('working','submitted','revision')))) $$;

create or replace function private.is_conversation_member(p_conversation_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from conversation_members cm
    where cm.conversation_id = p_conversation_id and cm.user_id = private.current_profile_id()) $$;

-- ---------- enable RLS ----------
alter table departments enable row level security;
alter table app_settings enable row level security;
alter table profiles enable row level security;
alter table work_orders enable row level security;
alter table work_internal_notes enable row level security;
alter table work_assignments enable row level security;
alter table work_files enable row level security;
alter table work_comments enable row level security;
alter table revisions enable row level security;
alter table notifications enable row level security;
alter table conversations enable row level security;
alter table conversation_members enable row level security;
alter table messages enable row level security;
alter table audit_logs enable row level security;

-- ---------- policies (all TO authenticated; (select fn()) lets Postgres cache per query) ----------
create policy departments_select on departments for select to authenticated using (true);
create policy departments_insert on departments for insert to authenticated with check ((select private.is_admin()));
create policy departments_update on departments for update to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy settings_select on app_settings for select to authenticated using (true);
create policy settings_write on app_settings for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

create policy profiles_select on profiles for select to authenticated using (
  auth_user_id = (select auth.uid())
  or (select private.is_admin())
  or ((select private.is_head()) and department_id = (select private.current_department_id())));

-- Employees never see deleted work. Admin / department heads can (to restore or audit).
create policy work_orders_select on work_orders for select to authenticated using (
  (select private.is_admin())
  or ((select private.is_head()) and department_id = (select private.current_department_id()))
  or (deleted_at is null and (
        current_assignee = (select private.current_profile_id())
        or private.was_assigned_to_work(id))));

create policy internal_notes_select on work_internal_notes for select to authenticated
  using (private.manages_work(work_id));

create policy assignments_select on work_assignments for select to authenticated using (
  assigned_to = (select private.current_profile_id()) or private.can_access_work(work_id));

create policy files_select on work_files for select to authenticated
  using (private.can_read_work_file(work_id, file_category));
create policy files_insert on work_files for insert to authenticated with check (
  uploaded_by = (select private.current_profile_id()) and private.can_upload_work_file(work_id, file_category));

create policy comments_select on work_comments for select to authenticated using (private.can_access_work(work_id));
create policy comments_insert on work_comments for insert to authenticated with check (
  user_id = (select private.current_profile_id()) and private.can_access_work(work_id));

create policy revisions_select on revisions for select to authenticated using (private.can_access_work(work_id));

create policy notifications_select on notifications for select to authenticated
  using (recipient_id = (select private.current_profile_id()));
create policy notifications_update on notifications for update to authenticated
  using (recipient_id = (select private.current_profile_id()))
  with check (recipient_id = (select private.current_profile_id()));

create policy conversations_select on conversations for select to authenticated using (private.is_conversation_member(id));
create policy members_select on conversation_members for select to authenticated
  using (user_id = (select private.current_profile_id()) or private.is_conversation_member(conversation_id));
create policy messages_select on messages for select to authenticated using (private.is_conversation_member(conversation_id));
create policy messages_insert on messages for insert to authenticated with check (
  sender_id = (select private.current_profile_id()) and private.is_conversation_member(conversation_id));

create policy audit_select on audit_logs for select to authenticated using ((select private.is_admin()));
