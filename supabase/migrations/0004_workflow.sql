-- ============================================================================
-- 0004 WORKFLOW — every state change is a SECURITY DEFINER function that
-- re-checks who is calling, writes the audit log and sends notifications.
-- Direct UPDATE/INSERT on work tables is revoked in 0007, so none of these
-- rules can be bypassed by calling the REST API by hand.
-- ============================================================================

-- ---------- internal helpers (not exposed through the API) ----------
create or replace function private.notify_user(p_recipient uuid, p_type notification_type, p_title text, p_message text, p_work_id uuid default null)
returns void language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, type, title, message, work_id)
  select p_recipient, p_type, p_title, p_message, p_work_id where p_recipient is not null $$;

create or replace function private.notify_heads(p_dept uuid, p_exclude uuid, p_type notification_type, p_title text, p_message text, p_work_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, type, title, message, work_id)
  select id, p_type, p_title, p_message, p_work_id from profiles
  where department_id = p_dept and role in ('head_vector','head_digitizing') and status = 'active'
    and (p_exclude is null or id <> p_exclude) $$;

create or replace function private.notify_admins(p_exclude uuid, p_type notification_type, p_title text, p_message text, p_work_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, type, title, message, work_id)
  select id, p_type, p_title, p_message, p_work_id from profiles
  where role = 'admin' and status = 'active' and (p_exclude is null or id <> p_exclude) $$;

create or replace function private.log_action(p_action text, p_entity_type text, p_entity_id text,
  p_metadata jsonb default '{}'::jsonb, p_prev jsonb default null, p_new jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare h json; v_meta jsonb := coalesce(p_metadata, '{}'::jsonb); v_order text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then h := null; end;
  if p_entity_type = 'work_order' then
    begin select order_number into v_order from work_orders where id = p_entity_id::uuid;
    exception when others then v_order := null; end;
    if v_order is not null then v_meta := v_meta || jsonb_build_object('order_number', v_order); end if;
  end if;
  insert into audit_logs (user_id, action, entity_type, entity_id, metadata, previous_value, new_value, ip_address, user_agent)
  values (private.current_profile_id(), p_action, p_entity_type, p_entity_id, v_meta, p_prev, p_new,
          nullif(trim(split_part(coalesce(h->>'x-forwarded-for', h->>'x-real-ip', ''), ',', 1)), ''),
          h->>'user-agent');
end $$;

-- ---------- CREATE / ASSIGN ----------
create or replace function public.create_work_order(
  p_department_id uuid, p_work_type text, p_priority work_priority,
  p_order_number text, p_design_name text, p_client_reference text,
  p_notes text, p_internal_comments text, p_deadline timestamptz,
  p_required_file_types text[], p_assignee uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare
  v_me uuid := private.current_profile_id();
  v_role user_role := private.current_role_name();
  v_a profiles; v_id uuid;
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  if not (private.is_admin() or private.is_head()) then raise exception 'Only Admin or a Department Head can assign work.'; end if;
  if trim(coalesce(p_order_number, '')) = '' then raise exception 'Order ID is required.'; end if;
  if trim(coalesce(p_work_type, '')) = '' then raise exception 'Work type is required.'; end if;

  select * into v_a from profiles where id = p_assignee;
  if not found or v_a.status <> 'active' then raise exception 'Unable to assign work because the employee is inactive.'; end if;
  if v_a.role = 'admin' then raise exception 'Work cannot be assigned to an Admin.'; end if;
  if v_a.department_id is distinct from p_department_id then
    raise exception 'That person does not belong to the selected department.'; end if;
  if v_role in ('head_vector','head_digitizing') then
    if p_department_id <> private.current_department_id() then raise exception 'You can only assign work in your own department.'; end if;
    if v_a.role in ('head_vector','head_digitizing') and v_a.id <> v_me then
      raise exception 'Heads can only assign work to employees in their department.'; end if;
  end if;

  begin
    insert into work_orders (work_number, order_number, design_name, client_reference, department_id, work_type,
      priority, status, notes, deadline, required_file_types, assigned_by, current_assignee, parent_assignee, self_handled)
    values (private.generate_work_number(), trim(p_order_number), nullif(trim(coalesce(p_design_name,'')), ''),
      nullif(trim(coalesce(p_client_reference,'')), ''), p_department_id, trim(p_work_type), p_priority, 'assigned',
      nullif(trim(coalesce(p_notes,'')), ''), p_deadline,
      coalesce(p_required_file_types, array['AI','JPG','PDF','EPS','SVG']), v_me, p_assignee,
      case when v_role <> 'admin' and v_a.id <> v_me then v_me end, v_a.id = v_me)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Order ID "%" already exists. Use a different Order ID.', trim(p_order_number);
  end;

  if nullif(trim(coalesce(p_internal_comments,'')), '') is not null then
    insert into work_internal_notes (work_id, notes) values (v_id, trim(p_internal_comments));
  end if;
  insert into work_assignments (work_id, assigned_by, assigned_to) values (v_id, v_me, p_assignee);
  perform private.notify_user(p_assignee, 'work_assigned', 'New Work Assigned',
    'Order ' || trim(p_order_number) || ' has been assigned to you.', v_id);
  perform private.log_action('assign_work', 'work_order', v_id::text, jsonb_build_object('assigned_to', p_assignee));
  return v_id;
end $$;

create or replace function public.head_take_personally(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_w work_orders;
begin
  if not private.is_head() then raise exception 'Only a Head can use this action.'; end if;
  update work_orders set self_handled = true, status = 'accepted', accepted_at = now()
   where id = p_work_id and current_assignee = v_me and status = 'assigned' and deleted_at is null
   returning * into v_w;
  if not found then raise exception 'This work is not waiting for your decision.'; end if;
  update work_assignments set accepted_at = now()
   where work_id = p_work_id and assigned_to = v_me and accepted_at is null;
  perform private.notify_user(v_w.assigned_by, 'system', 'Head Took Work Personally',
    'Order ' || v_w.order_number || ' will be done personally by the Head.', p_work_id);
  perform private.log_action('head_take_personally', 'work_order', p_work_id::text);
end $$;

create or replace function public.assign_work_to(p_work_id uuid, p_assignee uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public, private as $$
declare
  v_me uuid := private.current_profile_id(); v_w work_orders; v_a profiles; v_old uuid;
  v_keep_started boolean;
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to assign this work.'; end if;
  if v_w.status not in ('assigned','accepted','in_progress','revision_requested','on_hold') then
    raise exception 'This work can no longer be reassigned.'; end if;

  select * into v_a from profiles where id = p_assignee;
  if not found or v_a.status <> 'active' then raise exception 'Unable to assign work because the employee is inactive.'; end if;
  if v_a.role = 'admin' or v_a.department_id is distinct from v_w.department_id then
    raise exception 'That person cannot receive work from this department.'; end if;
  if not private.is_admin() and v_a.role in ('head_vector','head_digitizing') and v_a.id <> v_me then
    raise exception 'Heads can only assign work to employees.'; end if;
  if v_a.id = v_w.current_assignee then raise exception 'This work is already assigned to that person.'; end if;

  v_old := v_w.current_assignee;
  v_keep_started := v_w.status = 'revision_requested';   -- revision work keeps source access
  update work_assignments set ended_at = now() where work_id = p_work_id and ended_at is null;
  update work_orders set
      current_assignee = v_a.id,
      parent_assignee = case when private.is_admin() then null when v_a.id = v_me then null else v_me end,
      self_handled = (not private.is_admin() and v_a.id = v_me),
      status = case when v_keep_started then status else 'assigned' end,
      started_at = case when v_keep_started then started_at else null end,
      accepted_at = case when v_keep_started then accepted_at else null end
    where id = p_work_id;
  insert into work_assignments (work_id, assigned_by, assigned_to, reason) values (p_work_id, v_me, v_a.id, p_reason);
  update revisions set assigned_to = v_a.id where work_id = p_work_id and resolved_at is null;

  perform private.notify_user(v_a.id, 'work_assigned', 'New Work Assigned',
    'Order ' || v_w.order_number || ' has been assigned to you.', p_work_id);
  if v_old is not null and v_old <> v_me then
    perform private.notify_user(v_old, 'system', 'Work Reassigned',
      'Order ' || v_w.order_number || ' was reassigned to someone else.', p_work_id);
  end if;
  perform private.log_action('assign_work_to', 'work_order', p_work_id::text,
    jsonb_build_object('from', v_old, 'to', v_a.id, 'reason', p_reason));
end $$;

-- ---------- EMPLOYEE FLOW ----------
create or replace function public.accept_work(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  update work_orders set status = 'accepted', accepted_at = now()
   where id = p_work_id and current_assignee = private.current_profile_id()
     and status = 'assigned' and deleted_at is null;
  if not found then raise exception 'This work cannot be accepted right now.'; end if;
  update work_assignments set accepted_at = now()
   where work_id = p_work_id and assigned_to = private.current_profile_id() and accepted_at is null;
  perform private.log_action('accept_work', 'work_order', p_work_id::text);
end $$;

-- START WORKING: the ONLY statement that sets started_at. Storage/table policies
-- read started_at, so source files are physically locked until this runs.
create or replace function public.start_working(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_w work_orders; v_name text;
begin
  update work_orders set status = 'in_progress', started_at = now(), accepted_at = coalesce(accepted_at, now())
   where id = p_work_id and current_assignee = v_me and status in ('assigned','accepted') and deleted_at is null
   returning * into v_w;
  if not found then raise exception 'This work cannot be started: it is not assigned to you or is already in progress.'; end if;
  update work_assignments set started_at = now(), accepted_at = coalesce(accepted_at, now())
   where work_id = p_work_id and assigned_to = v_me and started_at is null;
  select display_name into v_name from profiles where id = v_me;
  perform private.notify_heads(v_w.department_id, v_me, 'work_started', 'Work Started', v_name || ' started order ' || v_w.order_number || '.', p_work_id);
  perform private.notify_admins(v_me, 'work_started', 'Work Started', v_name || ' started order ' || v_w.order_number || '.', p_work_id);
  perform private.log_action('start_working', 'work_order', p_work_id::text);
end $$;

create or replace function public.start_revision(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_w work_orders;
begin
  update work_orders set status = 'in_progress'
   where id = p_work_id and current_assignee = v_me and status = 'revision_requested' and deleted_at is null
   returning * into v_w;
  if not found then raise exception 'There is no revision waiting for you on this work.'; end if;
  update revisions set started_at = now() where work_id = p_work_id and resolved_at is null and started_at is null;
  perform private.log_action('start_revision', 'work_order', p_work_id::text);
end $$;

create or replace function public.submit_work(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_w work_orders; v_rev revisions; v_name text;
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found or v_w.current_assignee is distinct from v_me then raise exception 'This work is not assigned to you.'; end if;
  if v_w.status <> 'in_progress' then raise exception 'Work cannot be submitted from its current state.'; end if;

  select * into v_rev from revisions where work_id = p_work_id and resolved_at is null order by revision_number desc limit 1;
  if v_rev.id is null then
    if not exists (select 1 from work_files where work_id = p_work_id and file_category = 'submitted') then
      raise exception 'Upload your completed files before submitting.'; end if;
  else
    if not exists (select 1 from work_files where work_id = p_work_id and file_category = 'revision' and created_at >= v_rev.created_at) then
      raise exception 'Upload your revised files before resubmitting.'; end if;
  end if;

  update work_orders set status = case when v_rev.id is null then 'submitted'::work_status else 'resubmitted'::work_status end,
      submitted_at = now(), first_submitted_at = coalesce(first_submitted_at, now()),
      resubmitted_at = case when v_rev.id is not null then now() else resubmitted_at end
    where id = p_work_id;
  if v_rev.id is not null then update revisions set resolved_at = now() where id = v_rev.id; end if;

  select display_name into v_name from profiles where id = v_me;
  perform private.notify_heads(v_w.department_id, v_me, 'work_submitted', 'Work Submitted',
    v_name || ' submitted order ' || v_w.order_number || ' for review.', p_work_id);
  if private.is_head() then  -- a Head who did the work personally is reviewed by Admin
    perform private.notify_admins(v_me, 'work_submitted', 'Work Submitted',
      v_name || ' submitted order ' || v_w.order_number || ' for review.', p_work_id);
  end if;
  perform private.log_action(case when v_rev.id is null then 'submit_work' else 'resubmit_work' end, 'work_order', p_work_id::text);
end $$;

-- ---------- REVIEW ----------
create or replace function private.assert_can_review(p_work_id uuid) returns work_orders
language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders;
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to review this work.'; end if;
  if not private.is_admin() and v_w.current_assignee = private.current_profile_id() then
    raise exception 'You cannot review your own work. Ask Admin to review it.'; end if;
  return v_w;
end $$;

create or replace function public.start_review(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders;
begin
  v_w := private.assert_can_review(p_work_id);
  update work_orders set status = 'under_review' where id = p_work_id and status in ('submitted','resubmitted');
  if not found then raise exception 'This work is not waiting for review.'; end if;
  perform private.log_action('start_review', 'work_order', p_work_id::text);
end $$;

create or replace function public.request_revision(p_work_id uuid, p_reason revision_reason, p_comment text)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders; v_next int;
begin
  if trim(coalesce(p_comment, '')) = '' then raise exception 'A revision comment is required.'; end if;
  v_w := private.assert_can_review(p_work_id);
  if v_w.status not in ('submitted','under_review','resubmitted') then raise exception 'This work is not waiting for review.'; end if;
  select coalesce(max(revision_number), 0) + 1 into v_next from revisions where work_id = p_work_id;
  insert into revisions (work_id, revision_number, requested_by, assigned_to, reason, comment)
  values (p_work_id, v_next, private.current_profile_id(), v_w.current_assignee, p_reason, trim(p_comment));
  update work_orders set status = 'revision_requested', revision_requested_at = now(), revision_count = revision_count + 1
   where id = p_work_id;
  perform private.notify_user(v_w.current_assignee, 'revision_requested', 'Revision Requested',
    'Order ' || v_w.order_number || ': ' || left(trim(p_comment), 120), p_work_id);
  perform private.log_action('request_revision', 'work_order', p_work_id::text,
    jsonb_build_object('revision_number', v_next, 'reason', p_reason));
end $$;

create or replace function public.approve_work(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders; v_me uuid := private.current_profile_id(); v_final int;
begin
  v_w := private.assert_can_review(p_work_id);
  if v_w.status not in ('submitted','under_review','resubmitted') then raise exception 'Work must be submitted before it can be approved.'; end if;
  select max(version) into v_final from work_files where work_id = p_work_id and file_category in ('submitted','revision');
  update work_orders set status = 'success', completed_at = now(), approved_by = v_me, final_version = v_final
   where id = p_work_id;
  perform private.notify_user(v_w.current_assignee, 'work_success', 'Work Approved',
    'Order ' || v_w.order_number || ' was approved. Great work!', p_work_id);
  if v_w.assigned_by <> v_me and v_w.assigned_by <> v_w.current_assignee then
    perform private.notify_user(v_w.assigned_by, 'work_success', 'Work Approved',
      'Order ' || v_w.order_number || ' was approved.', p_work_id);
  end if;
  perform private.log_action('approve_work', 'work_order', p_work_id::text, jsonb_build_object('final_version', v_final));
end $$;

-- ---------- MANAGEMENT (Admin / department Head) ----------
create or replace function public.set_work_priority(p_work_id uuid, p_priority work_priority)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders;
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to change this priority.'; end if;
  if v_w.status in ('success','cancelled','archived') then raise exception 'This work has already been completed.'; end if;
  update work_orders set priority = p_priority where id = p_work_id;
  perform private.log_action('set_priority', 'work_order', p_work_id::text, '{}'::jsonb,
    jsonb_build_object('priority', v_w.priority), jsonb_build_object('priority', p_priority));
end $$;

create or replace function public.set_work_status(p_work_id uuid, p_action text)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders;
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to change this work.'; end if;
  if p_action = 'hold' then
    if v_w.status in ('success','cancelled','archived','on_hold') then raise exception 'This work cannot be put on hold.'; end if;
    update work_orders set status = 'on_hold' where id = p_work_id;
  elsif p_action = 'resume' then
    if v_w.status <> 'on_hold' then raise exception 'This work is not on hold.'; end if;
    update work_orders set status = case when started_at is null then 'assigned'::work_status else 'in_progress'::work_status end where id = p_work_id;
  elsif p_action = 'cancel' then
    if v_w.status in ('success','cancelled','archived') then raise exception 'This work has already been completed.'; end if;
    update work_orders set status = 'cancelled' where id = p_work_id;
  elsif p_action = 'archive' then
    if not private.is_admin() then raise exception 'Only Admin can archive work.'; end if;
    if v_w.status not in ('success','cancelled') then raise exception 'Only finished work can be archived.'; end if;
    update work_orders set status = 'archived' where id = p_work_id;
  else raise exception 'Unknown action.'; end if;
  perform private.log_action(p_action || '_work', 'work_order', p_work_id::text);
end $$;

-- DELETE: soft delete. Disappears for employees immediately; kept for history/reports.
create or replace function public.delete_work(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders; v_me uuid := private.current_profile_id();
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to delete this work.'; end if;
  if v_w.status = 'success' and not private.is_admin() then raise exception 'Only Admin can delete approved work.'; end if;
  update work_orders set deleted_at = now(), deleted_by = v_me where id = p_work_id;
  if v_w.current_assignee is not null and v_w.current_assignee <> v_me then
    perform private.notify_user(v_w.current_assignee, 'system', 'Work Removed',
      'Order ' || v_w.order_number || ' was removed from your queue.', null);
  end if;
  perform private.log_action('delete_work', 'work_order', p_work_id::text);
end $$;

create or replace function public.restore_work(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_admin() then raise exception 'Only Admin can restore deleted work.'; end if;
  begin
    update work_orders set deleted_at = null, deleted_by = null where id = p_work_id and deleted_at is not null;
  exception when unique_violation then
    raise exception 'Cannot restore: another active work already uses this Order ID.';
  end;
  if not found then raise exception 'Deleted work not found.'; end if;
  perform private.log_action('restore_work', 'work_order', p_work_id::text);
end $$;

-- ---------- SMALL UTILITIES ----------
create or replace function public.set_work_thumbnail(p_work_id uuid, p_path text)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if not private.can_access_work(p_work_id) then raise exception 'You do not have permission to change this work.'; end if;
  update work_orders set thumbnail_path = p_path where id = p_work_id;
end $$;

create or replace function public.log_file_download(p_file_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_f work_files;
begin
  select * into v_f from work_files where id = p_file_id;
  if not found or not private.can_read_work_file(v_f.work_id, v_f.file_category) then
    raise exception 'You do not have permission to download this file.'; end if;
  perform private.log_action('download_file', 'work_order', v_f.work_id::text,
    jsonb_build_object('file_name', v_f.file_name, 'category', v_f.file_category, 'version', v_f.version));
end $$;

create or replace function public.complete_password_change()
returns void language sql security definer set search_path = public, private as $$
  update profiles set must_change_password = false where auth_user_id = auth.uid() $$;

create or replace function public.set_my_avatar(p_url text)
returns void language sql security definer set search_path = public, private as $$
  update profiles set avatar_url = p_url where auth_user_id = auth.uid() $$;

-- display names for people on a work order / chat, without exposing contact details
create or replace function public.get_display_profiles(p_ids uuid[])
returns table (id uuid, display_name text, role user_role, avatar_url text)
language plpgsql stable security definer set search_path = public, private as $$
begin
  if private.current_profile_id() is null then raise exception 'Not authenticated'; end if;
  return query select p.id, p.display_name, p.role, p.avatar_url from profiles p
   where p.id = any (p_ids[1:300]);
end $$;
