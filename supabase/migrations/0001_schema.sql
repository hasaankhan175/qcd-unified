-- ============================================================================
-- QUALITY CARE DIGITIZING WORKFLOW — 0001 SCHEMA
-- Run migrations 0001..0007 in order on a FRESH Supabase project.
-- ============================================================================
create extension if not exists pg_trgm with schema extensions;
create schema if not exists private;
grant usage on schema private to authenticated, service_role;

-- ---------- ENUMS ----------
create type user_role as enum ('admin','head_vector','head_digitizing','vector_artist','digitizer');
create type user_status as enum ('active','inactive','suspended');
create type work_status as enum (
  'assigned','accepted','in_progress','submitted','under_review',
  'revision_requested','resubmitted','success','cancelled','on_hold','archived');
create type work_priority as enum ('critical','high','normal','low');
create type file_category as enum ('source','working','submitted','revision','final','reference');
create type notification_type as enum (
  'work_assigned','work_started','work_submitted','revision_requested',
  'work_success','message','group_message','system');
create type conversation_type as enum ('direct','group');
create type revision_reason as enum (
  'incorrect_tracing','missing_detail','wrong_dimensions','poor_cleanup',
  'incorrect_stitch_settings','thread_issue','color_issue','file_format_issue',
  'client_requirement_missed','other');

-- ---------- DEPARTMENTS / SETTINGS ----------
create table departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  code text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------- PROFILES ----------
create table profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  employee_id text unique,
  full_name text not null,
  display_name text not null,
  username text not null unique,
  role user_role not null,
  department_id uuid references departments(id),
  joining_date date,
  phone text,
  email text,
  avatar_url text,
  status user_status not null default 'active',
  must_change_password boolean not null default true,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index idx_profiles_role_status on profiles(role, status);
create index idx_profiles_department on profiles(department_id, status);
create index idx_profiles_name_trgm on profiles using gin (display_name extensions.gin_trgm_ops);

-- ---------- WORK ORDERS ----------
-- The ORDER ID (order_number) is the identifier people see everywhere in the UI.
-- work_number is an internal, auto-generated reference and is never displayed.
create table work_orders (
  id uuid primary key default gen_random_uuid(),
  work_number text not null unique,
  order_number text not null,
  design_name text,
  client_reference text,
  department_id uuid not null references departments(id),
  work_type text not null,
  priority work_priority not null default 'normal',
  status work_status not null default 'assigned',
  thumbnail_path text,
  notes text,
  required_file_types text[] not null default array['AI','JPG','PDF','EPS','SVG'],

  assigned_by uuid not null references profiles(id),
  current_assignee uuid references profiles(id),
  parent_assignee uuid references profiles(id),
  self_handled boolean not null default false,
  approved_by uuid references profiles(id),
  final_version int,

  deadline timestamptz,
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_at timestamptz,
  submitted_at timestamptz,
  first_submitted_at timestamptz,
  revision_requested_at timestamptz,
  resubmitted_at timestamptz,
  completed_at timestamptz,
  revision_count int not null default 0,

  -- soft delete: hidden from employees, kept for history and reports
  deleted_at timestamptz,
  deleted_by uuid references profiles(id),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index uq_wo_order_number on work_orders (lower(order_number)) where deleted_at is null;
create index idx_wo_assignee_status on work_orders (current_assignee, status) where deleted_at is null;
create index idx_wo_dept_status on work_orders (department_id, status, assigned_at desc) where deleted_at is null;
create index idx_wo_active_queue on work_orders (assigned_at) where deleted_at is null and status not in ('success','cancelled','archived');
create index idx_wo_completed on work_orders (completed_at) where status = 'success' and deleted_at is null;
create index idx_wo_assignee_completed on work_orders (current_assignee, completed_at) where status = 'success' and deleted_at is null;
create index idx_wo_deadline on work_orders (deadline) where deadline is not null and deleted_at is null and status not in ('success','cancelled','archived');
create index idx_wo_priority on work_orders (priority, assigned_at);
create index idx_wo_assigned_at on work_orders (assigned_at desc);
create index idx_wo_order_trgm on work_orders using gin (order_number extensions.gin_trgm_ops);
create index idx_wo_client_trgm on work_orders using gin (client_reference extensions.gin_trgm_ops);
create index idx_wo_design_trgm on work_orders using gin (design_name extensions.gin_trgm_ops);

-- internal comments are admin/head only, so they live in their own table
create table work_internal_notes (
  work_id uuid primary key references work_orders(id) on delete cascade,
  notes text not null,
  updated_at timestamptz not null default now()
);

-- ---------- ASSIGNMENT CHAIN ----------
create table work_assignments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references work_orders(id) on delete cascade,
  assigned_by uuid not null references profiles(id),
  assigned_to uuid not null references profiles(id),
  assigned_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  reason text
);
create index idx_wa_work on work_assignments (work_id, assigned_at);
create index idx_wa_assignee on work_assignments (assigned_to, assigned_at);

-- ---------- FILES (versioned, never overwritten) ----------
create table work_files (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references work_orders(id) on delete cascade,
  uploaded_by uuid not null references profiles(id),
  file_name text not null,
  storage_path text not null,
  file_type text not null,
  file_category file_category not null,
  version int not null default 1,
  is_required boolean not null default false,
  file_size bigint,
  created_at timestamptz not null default now()
);
create index idx_wf_work on work_files (work_id, file_category, created_at);
create index idx_wf_name_trgm on work_files using gin (file_name extensions.gin_trgm_ops);

create or replace function private.set_work_file_version() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select coalesce(max(version), 0) + 1 into new.version
  from work_files where work_id = new.work_id and file_name = new.file_name;
  return new;
end $$;
create trigger trg_work_files_version before insert on work_files
  for each row execute function private.set_work_file_version();

-- ---------- COMMENTS / REVISIONS ----------
create table work_comments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references work_orders(id) on delete cascade,
  user_id uuid not null references profiles(id),
  comment text not null,
  created_at timestamptz not null default now()
);
create index idx_wc_work on work_comments (work_id, created_at);
create index idx_wc_comment_trgm on work_comments using gin (comment extensions.gin_trgm_ops);

create table revisions (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references work_orders(id) on delete cascade,
  revision_number int not null,
  requested_by uuid not null references profiles(id),
  assigned_to uuid references profiles(id),
  reason revision_reason not null default 'other',
  comment text not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  resolved_at timestamptz,
  unique (work_id, revision_number)
);
create index idx_rev_created on revisions (created_at);
create index idx_rev_assignee on revisions (assigned_to, created_at);

-- ---------- NOTIFICATIONS ----------
create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  type notification_type not null,
  title text not null,
  message text not null,
  work_id uuid references work_orders(id) on delete cascade,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_notif_recipient on notifications (recipient_id, created_at desc);
create index idx_notif_unread on notifications (recipient_id) where read = false;

-- ---------- CHAT ----------
create table conversations (
  id uuid primary key default gen_random_uuid(),
  type conversation_type not null default 'direct',
  title text,
  direct_key text unique,
  created_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table conversation_members (
  conversation_id uuid not null references conversations(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);
create index idx_cm_user on conversation_members (user_id);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references profiles(id),
  message text,
  attachment_path text,
  attachment_name text,
  reply_to_id uuid references messages(id) on delete set null,
  created_at timestamptz not null default now(),
  check (message is not null or attachment_path is not null)
);
create index idx_msg_conv on messages (conversation_id, created_at desc);
create index idx_msg_trgm on messages using gin (message extensions.gin_trgm_ops);

-- ---------- AUDIT ----------
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  previous_value jsonb,
  new_value jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index idx_audit_created on audit_logs (created_at desc);
create index idx_audit_user on audit_logs (user_id, created_at desc);
create index idx_audit_action on audit_logs (action, created_at desc);
create index idx_audit_entity on audit_logs (entity_type, entity_id);

-- ---------- updated_at ----------
create or replace function private.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger trg_profiles_updated before update on profiles for each row execute function private.set_updated_at();
create trigger trg_wo_updated before update on work_orders for each row execute function private.set_updated_at();

create sequence work_number_seq start 1;
create or replace function private.generate_work_number() returns text language sql as $$
  select 'WORK-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('work_number_seq')::text, 6, '0') $$;

-- ---------- time helpers (all reports use the company timezone) ----------
create or replace function private.day_start(p_tz text) returns timestamptz language sql stable as $$
  select date_trunc('day', now() at time zone p_tz) at time zone p_tz $$;

-- ---------- default settings ----------
insert into app_settings (key, value) values
  ('company_name', '"Quality Care Digitizing"'),
  ('work_types', '["Vector Tracing","Embroidery Digitizing","Logo Vectorization","Design Cleanup","Artwork Preparation","Revision","Production File"]'),
  ('default_required_files', '["AI","JPG","PDF","EPS","SVG"]');
