-- ============================================================================
-- 0005 REPORTING — aggregate in the database (one round trip each) instead of
-- running dozens of count queries from the app. All ranges use the company
-- timezone passed by the app. Deleted work is excluded everywhere.
-- ============================================================================

create or replace function public.resolve_range(p_preset text default 'this_month', p_from date default null,
  p_to date default null, p_tz text default 'UTC')
returns table (range_from timestamptz, range_to timestamptz)
language plpgsql stable set search_path = public as $$
declare v_l timestamp := date_trunc('day', now() at time zone p_tz); v_f timestamp; v_t timestamp;
begin
  case p_preset
    when 'today' then v_f := v_l; v_t := v_l + interval '1 day';
    when 'yesterday' then v_f := v_l - interval '1 day'; v_t := v_l;
    when 'last_7' then v_f := v_l - interval '6 days'; v_t := v_l + interval '1 day';
    when 'last_30' then v_f := v_l - interval '29 days'; v_t := v_l + interval '1 day';
    when 'last_month' then v_f := date_trunc('month', v_l) - interval '1 month'; v_t := date_trunc('month', v_l);
    when 'custom' then
      v_f := coalesce(p_from, date_trunc('month', v_l)::date)::timestamp;
      v_t := coalesce(p_to, v_l::date)::timestamp + interval '1 day';
    else v_f := date_trunc('month', v_l); v_t := date_trunc('month', v_l) + interval '1 month';
  end case;
  return query select v_f at time zone p_tz, v_t at time zone p_tz;
end $$;

-- Dashboard numbers for whoever is logged in (admin: company, head: department, employee: own)
create or replace function public.get_dashboard_stats(p_tz text default 'UTC')
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare
  v_me uuid := private.current_profile_id(); v_role user_role := private.current_role_name();
  v_dept uuid := private.current_department_id();
  v_today timestamptz := private.day_start(p_tz);
  v_month timestamptz := date_trunc('month', now() at time zone p_tz) at time zone p_tz;
  v_res jsonb; v_people jsonb := '{}'::jsonb;
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  select jsonb_build_object(
    'assigned_today', count(*) filter (where assigned_at >= v_today),
    'assigned', count(*) filter (where status in ('assigned','accepted')),
    'in_progress', count(*) filter (where status = 'in_progress'),
    'awaiting_review', count(*) filter (where status in ('submitted','under_review','resubmitted')),
    'revision_pending', count(*) filter (where status = 'revision_requested'),
    'completed_today', count(*) filter (where status = 'success' and completed_at >= v_today),
    'completed_month', count(*) filter (where status = 'success' and completed_at >= v_month),
    'overdue', count(*) filter (where deadline < now() and status not in ('success','cancelled','archived')))
  into v_res
  from work_orders wo
  where wo.deleted_at is null and (
    v_role = 'admin'
    or (v_role in ('head_vector','head_digitizing') and wo.department_id = v_dept)
    or wo.current_assignee = v_me);
  if v_role = 'admin' then
    select jsonb_build_object(
      'active_employees', count(*),
      'vector_artists', count(*) filter (where role = 'vector_artist'),
      'digitizers', count(*) filter (where role = 'digitizer'),
      'heads', count(*) filter (where role in ('head_vector','head_digitizing')))
    into v_people from profiles where status = 'active' and role <> 'admin';
  end if;
  return v_res || v_people;
end $$;

-- Employee queue tab counts
create or replace function public.get_my_queue_counts()
returns jsonb language sql stable security definer set search_path = public, private as $$
  select jsonb_build_object(
    'new', count(*) filter (where status in ('assigned','accepted')),
    'progress', count(*) filter (where status = 'in_progress'),
    'revision', count(*) filter (where status = 'revision_requested'),
    'submitted', count(*) filter (where status in ('submitted','under_review','resubmitted')),
    'done', count(*) filter (where status = 'success'))
  from work_orders where current_assignee = private.current_profile_id() and deleted_at is null $$;

-- Workload assistant / board
create or replace function public.get_department_workload(p_department uuid, p_tz text default 'UTC')
returns table (id uuid, display_name text, role user_role, avatar_url text, active bigint,
               pending_review bigint, completed_today bigint, avg_minutes numeric)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare v_today timestamptz := private.day_start(p_tz);
begin
  if not (private.is_admin() or (private.is_head() and p_department = private.current_department_id())) then
    raise exception 'You do not have permission to view this workload.'; end if;
  return query
  with agg as (
    select wo.current_assignee as pid,
      count(*) filter (where wo.status in ('assigned','accepted','in_progress','revision_requested')) as act,
      count(*) filter (where wo.status in ('submitted','under_review','resubmitted')) as pend,
      count(*) filter (where wo.status = 'success' and wo.completed_at >= v_today) as done,
      round(avg(extract(epoch from wo.completed_at - wo.started_at) / 60)
        filter (where wo.status = 'success' and wo.started_at is not null), 1) as avg_min
    from work_orders wo
    where wo.department_id = p_department and wo.deleted_at is null and wo.current_assignee is not null
      and (wo.status not in ('success','cancelled','archived') or wo.completed_at >= now() - interval '30 days')
    group by wo.current_assignee)
  select p.id, p.display_name, p.role, p.avatar_url, coalesce(a.act, 0), coalesce(a.pend, 0), coalesce(a.done, 0), a.avg_min
  from profiles p left join agg a on a.pid = p.id
  where p.department_id = p_department and p.status = 'active'
    and p.role in ('head_vector','head_digitizing','vector_artist','digitizer')
  order by coalesce(a.act, 0), p.display_name;
end $$;

-- One employee's numbers (admin, their head, or themselves)
create or replace function public.get_employee_stats(p_profile uuid, p_tz text default 'UTC')
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare
  v_t profiles; v_today timestamptz := private.day_start(p_tz);
  v_week timestamptz := date_trunc('week', now() at time zone p_tz) at time zone p_tz;
  v_month timestamptz := date_trunc('month', now() at time zone p_tz) at time zone p_tz;
begin
  select * into v_t from profiles where id = p_profile;
  if not found then raise exception 'Employee not found.'; end if;
  if not (private.is_admin() or v_t.id = private.current_profile_id()
          or (private.is_head() and v_t.department_id = private.current_department_id())) then
    raise exception 'You do not have permission to view this employee.'; end if;
  return (select jsonb_build_object(
      'active', count(*) filter (where status in ('assigned','accepted','in_progress')),
      'pending_review', count(*) filter (where status in ('submitted','under_review','resubmitted')),
      'revision_tasks', count(*) filter (where status = 'revision_requested'),
      'overdue', count(*) filter (where deadline < now() and status not in ('success','cancelled','archived')),
      'completed_today', count(*) filter (where status = 'success' and completed_at >= v_today),
      'completed_week', count(*) filter (where status = 'success' and completed_at >= v_week),
      'completed_month', count(*) filter (where status = 'success' and completed_at >= v_month),
      'completed_3m', count(*) filter (where status = 'success' and completed_at >= now() - interval '3 months'),
      'completed_all', count(*) filter (where status = 'success'),
      'with_revision', count(*) filter (where status = 'success' and revision_count > 0),
      'rework', coalesce(sum(revision_count), 0),
      'avg_minutes', round(avg(extract(epoch from completed_at - started_at) / 60)
         filter (where status = 'success' and started_at is not null)::numeric, 1),
      'active_days', count(distinct (completed_at at time zone p_tz)::date) filter (where status = 'success'))
    from work_orders where current_assignee = p_profile and deleted_at is null)
  || jsonb_build_object('total_assigned',
      (select count(distinct wa.work_id) from work_assignments wa join work_orders w on w.id = wa.work_id
        where wa.assigned_to = p_profile and w.deleted_at is null));
end $$;

-- Productivity per employee for a period (counts only SUCCESS = approved work)
create or replace function public.get_employee_report(p_preset text default 'this_month', p_from date default null,
  p_to date default null, p_tz text default 'UTC')
returns table (profile_id uuid, display_name text, role user_role, department text, assigned bigint, completed bigint,
               with_revision bigint, first_pass bigint, rework bigint, avg_minutes numeric, active_days bigint, active_now bigint)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare v_dept uuid; v_from timestamptz; v_to timestamptz;
begin
  if private.is_admin() then v_dept := null;
  elsif private.is_head() then v_dept := private.current_department_id();
  else raise exception 'You do not have permission to view reports.'; end if;
  select r.range_from, r.range_to into v_from, v_to from public.resolve_range(p_preset, p_from, p_to, p_tz) r;
  return query
  select p.id, p.display_name, p.role, d.name,
    coalesce(a.assigned, 0), coalesce(c.completed, 0), coalesce(c.with_rev, 0),
    coalesce(c.completed, 0) - coalesce(c.with_rev, 0), coalesce(r.rework, 0), c.avg_min,
    coalesce(c.days, 0), coalesce(w.active_now, 0)
  from profiles p
  left join departments d on d.id = p.department_id
  left join (select wa.assigned_to as pid, count(distinct wa.work_id) as assigned
             from work_assignments wa join work_orders wo on wo.id = wa.work_id
             where wo.deleted_at is null and wa.assigned_at >= v_from and wa.assigned_at < v_to group by 1) a on a.pid = p.id
  left join (select wo.current_assignee as pid, count(*) as completed,
                    count(*) filter (where wo.revision_count > 0) as with_rev,
                    round(avg(extract(epoch from wo.completed_at - wo.started_at) / 60)
                      filter (where wo.started_at is not null)::numeric, 1) as avg_min,
                    count(distinct (wo.completed_at at time zone p_tz)::date) as days
             from work_orders wo
             where wo.status = 'success' and wo.deleted_at is null and wo.completed_at >= v_from and wo.completed_at < v_to
             group by 1) c on c.pid = p.id
  left join (select rv.assigned_to as pid, count(*) as rework
             from revisions rv join work_orders wo on wo.id = rv.work_id
             where wo.deleted_at is null and rv.created_at >= v_from and rv.created_at < v_to group by 1) r on r.pid = p.id
  left join (select wo.current_assignee as pid, count(*) as active_now from work_orders wo
             where wo.deleted_at is null and wo.status in ('assigned','accepted','in_progress','revision_requested')
             group by 1) w on w.pid = p.id
  where p.role in ('head_vector','head_digitizing','vector_artist','digitizer')
    and (v_dept is null or p.department_id = v_dept)
    and (p.status = 'active' or coalesce(c.completed, 0) > 0)
  order by coalesce(c.completed, 0) desc, p.display_name;
end $$;

-- Company analytics (Admin only)
create or replace function public.get_analytics(p_preset text default 'last_30', p_from date default null,
  p_to date default null, p_tz text default 'UTC', p_gran text default 'day')
returns jsonb language plpgsql stable security definer set search_path = public, private as $$
declare v_from timestamptz; v_to timestamptz; v_gran text := case when p_gran in ('day','week','month') then p_gran else 'day' end;
begin
  if not private.is_admin() then raise exception 'Only Admin can view analytics.'; end if;
  select r.range_from, r.range_to into v_from, v_to from public.resolve_range(p_preset, p_from, p_to, p_tz) r;
  return jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to),
    'production', (select coalesce(jsonb_agg(row_to_json(t) order by t.bucket), '[]'::jsonb) from (
        select to_char(date_trunc(v_gran, wo.completed_at at time zone p_tz), 'YYYY-MM-DD') as bucket,
               count(*) filter (where d.code = 'VECTOR') as vector,
               count(*) filter (where d.code = 'DIGITIZING') as digitizing
        from work_orders wo join departments d on d.id = wo.department_id
        where wo.status = 'success' and wo.deleted_at is null and wo.completed_at >= v_from and wo.completed_at < v_to
        group by 1) t),
    'kpis', (select jsonb_build_object(
        'completed', count(*),
        'vector_total', count(*) filter (where d.code = 'VECTOR'),
        'digitizing_total', count(*) filter (where d.code = 'DIGITIZING'),
        'first_pass', count(*) filter (where wo.revision_count = 0),
        'with_revision', count(*) filter (where wo.revision_count > 0),
        'rework', coalesce(sum(wo.revision_count), 0),
        'avg_completion_minutes', round(avg(extract(epoch from wo.completed_at - wo.started_at) / 60)
            filter (where wo.started_at is not null)::numeric, 1),
        'avg_queue_minutes', round(avg(extract(epoch from wo.started_at - wo.assigned_at) / 60)
            filter (where wo.started_at is not null)::numeric, 1))
      from work_orders wo join departments d on d.id = wo.department_id
      where wo.status = 'success' and wo.deleted_at is null and wo.completed_at >= v_from and wo.completed_at < v_to),
    'queue', (select jsonb_build_object(
        'pending', count(*) filter (where status in ('assigned','accepted')),
        'in_progress', count(*) filter (where status = 'in_progress'),
        'in_review', count(*) filter (where status in ('submitted','under_review','resubmitted')),
        'revision', count(*) filter (where status = 'revision_requested'),
        'overdue', count(*) filter (where deadline < now()))
      from work_orders where deleted_at is null and status not in ('success','cancelled','archived')),
    'status_counts', (select coalesce(jsonb_object_agg(s.status::text, s.c), '{}'::jsonb)
      from (select status, count(*) as c from work_orders
            where deleted_at is null and assigned_at >= v_from and assigned_at < v_to group by 1) s),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('reason', x.reason, 'count', x.c) order by x.c desc), '[]'::jsonb)
      from (select rv.reason, count(*) as c from revisions rv join work_orders wo on wo.id = rv.work_id
            where wo.deleted_at is null and rv.created_at >= v_from and rv.created_at < v_to group by 1) x),
    'departments', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'completed', x.completed,
          'with_revision', x.with_revision)), '[]'::jsonb)
      from (select d.name, count(*) as completed, count(*) filter (where wo.revision_count > 0) as with_revision
            from work_orders wo join departments d on d.id = wo.department_id
            where wo.status = 'success' and wo.deleted_at is null and wo.completed_at >= v_from and wo.completed_at < v_to
            group by d.name) x));
end $$;

-- Who did what (attendance / activity summary, Admin only)
create or replace function public.get_activity_summary(p_preset text default 'today', p_from date default null,
  p_to date default null, p_tz text default 'UTC')
returns table (profile_id uuid, display_name text, role user_role, actions bigint, first_action timestamptz,
               last_action timestamptz, days_active bigint)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare v_from timestamptz; v_to timestamptz;
begin
  if not private.is_admin() then raise exception 'Only Admin can view activity.'; end if;
  select r.range_from, r.range_to into v_from, v_to from public.resolve_range(p_preset, p_from, p_to, p_tz) r;
  return query
  select p.id, p.display_name, p.role, count(*), min(a.created_at), max(a.created_at),
         count(distinct (a.created_at at time zone p_tz)::date)
  from audit_logs a join profiles p on p.id = a.user_id
  where a.created_at >= v_from and a.created_at < v_to
  group by p.id, p.display_name, p.role order by count(*) desc;
end $$;
