-- ============================================================================
-- 0009 CUSTOMER PORTAL
-- One system for customers, sales, admin, heads, vector artists, digitizers.
--
--  * Customers live in their OWN table (`customers`), NOT in `profiles`.
--    A customer therefore has no employee profile, and every existing
--    employee policy (work, files, chat, audit ...) denies them automatically.
--  * Customer-facing order = `customer_orders` (Order ID  VO-1000, VO-1001 ...).
--    When Admin / the Head assigns it, a production `work_orders` row is
--    created with the SAME Order ID and linked through customer_orders.work_id.
--  * Customers never see who works on an order, only its status.
--  * Every state change is a SECURITY DEFINER function; direct writes are revoked.
-- Run AFTER 0001-0008.
-- ============================================================================

create sequence if not exists customer_order_seq start 1000;     -- first order: VO-1000
create sequence if not exists customer_invoice_seq start 1000;   -- first invoice: INV-1000

-- ---------- TABLES ----------
create table customers (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  company text,
  email text not null,
  phone text,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);
create index idx_customers_name_trgm on customers using gin (full_name extensions.gin_trgm_ops);

create table customer_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique default ('VO-' || nextval('customer_order_seq')),
  customer_id uuid not null references customers(id),
  order_name text not null,
  service text not null check (service in ('vector','embroidery')),
  speed text not null default 'regular' check (speed in ('regular','rush')),
  status text not null default 'submitted'
    check (status in ('submitted','preview_sent','changes_requested','completed','cancelled')),
  instructions text,
  specs jsonb not null default '{}'::jsonb,
  price numeric(10,2) check (price is null or price >= 0),
  currency text not null default 'USD',
  work_id uuid references work_orders(id) on delete set null,
  submitted_at timestamptz not null default now(),
  preview_sent_at timestamptz,
  approved_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index uq_customer_orders_work on customer_orders (work_id) where work_id is not null;
create index idx_co_customer on customer_orders (customer_id, created_at desc);
create index idx_co_status on customer_orders (status, created_at desc);
create index idx_co_service on customer_orders (service, status);
create index idx_co_order_trgm on customer_orders using gin (order_no extensions.gin_trgm_ops);
create index idx_co_name_trgm on customer_orders using gin (order_name extensions.gin_trgm_ops);

create trigger trg_customer_orders_updated before update on customer_orders
  for each row execute function private.set_updated_at();

create table customer_order_files (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references customer_orders(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  file_size bigint,
  mime text,
  created_at timestamptz not null default now()
);
create index idx_cof_order on customer_order_files (order_id);

-- the before/after pair the vector artist (or a head) chose to show the customer
create table work_previews (
  work_id uuid primary key references work_orders(id) on delete cascade,
  before_path text,
  after_path text not null,
  set_by uuid references profiles(id),
  set_at timestamptz not null default now()
);

create table customer_messages (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  order_id uuid references customer_orders(id) on delete set null,
  sender_kind text not null check (sender_kind in ('customer','staff')),
  sender_profile_id uuid references profiles(id),
  sender_name text,
  body text not null check (length(trim(body)) > 0 and length(body) <= 4000),
  created_at timestamptz not null default now(),
  read_by_customer_at timestamptz,
  read_by_staff_at timestamptz
);
create index idx_cm_thread on customer_messages (customer_id, created_at);

create table customer_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_no text not null unique default ('INV-' || nextval('customer_invoice_seq')),
  order_id uuid not null unique references customer_orders(id) on delete cascade,
  customer_id uuid not null references customers(id),
  amount numeric(10,2) not null default 0,
  currency text not null default 'USD',
  issued_at timestamptz,            -- null = waiting for sales to set the price; customer cannot see it yet
  created_at timestamptz not null default now()
);
create index idx_ci_customer on customer_invoices (customer_id, issued_at desc);

create table customer_notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  order_id uuid references customer_orders(id) on delete cascade,
  title text not null,
  body text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index idx_cn_customer on customer_notifications (customer_id, created_at desc);

-- ---------- HELPERS (private schema: not exposed through the API) ----------
create or replace function private.current_customer_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from customers where auth_user_id = auth.uid() and status = 'active' $$;

-- Admin or Sales: may talk to customers, edit orders and set prices
create or replace function private.is_customer_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.current_role_name() in ('admin','salesperson'), false) $$;

-- anyone internal who may look at customer orders
create or replace function private.is_order_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(private.current_role_name() in ('admin','salesperson','head_vector','head_digitizing'), false) $$;

-- Admin/Sales see every order; a Head sees only orders of their own service
create or replace function private.can_see_service(p_service text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
       private.current_role_name() in ('admin','salesperson')
    or (private.current_role_name() = 'head_vector' and p_service = 'vector')
    or (private.current_role_name() = 'head_digitizing' and p_service = 'embroidery'), false) $$;

create or replace function private.notify_sales(p_exclude uuid, p_type notification_type, p_title text, p_message text, p_work_id uuid)
returns void language sql security definer set search_path = public as $$
  insert into notifications (recipient_id, type, title, message, work_id)
  select id, p_type, p_title, p_message, p_work_id from profiles
  where role = 'salesperson' and status = 'active' and (p_exclude is null or id <> p_exclude) $$;

create or replace function private.notify_customer(p_customer uuid, p_order uuid, p_title text, p_body text)
returns void language sql security definer set search_path = public as $$
  insert into customer_notifications (customer_id, order_id, title, body) values (p_customer, p_order, p_title, p_body) $$;

-- What production is told about an order: rush flag, the customer's instructions and specs. NEVER the customer's identity.
create or replace function private.build_order_notes(p_speed text, p_instructions text, p_specs jsonb)
returns text language sql immutable set search_path = public as $$
  select nullif(trim(
    case when p_speed = 'rush' then 'RUSH ORDER' || E'\n' else '' end
    || coalesce(p_instructions, '')
    || coalesce(E'\n\n' || (select string_agg(key || ': ' || value, E'\n') from jsonb_each_text(coalesce(p_specs, '{}'::jsonb)) where nullif(trim(value), '') is not null), '')
  ), '') $$;

create or replace function private.service_department(p_service text) returns uuid
language sql stable security definer set search_path = public as $$
  select id from departments where code = case p_service when 'vector' then 'VECTOR' else 'DIGITIZING' end $$;

-- ---------- ROW LEVEL SECURITY ----------
alter table customers enable row level security;
alter table customer_orders enable row level security;
alter table customer_order_files enable row level security;
alter table work_previews enable row level security;
alter table customer_messages enable row level security;
alter table customer_invoices enable row level security;
alter table customer_notifications enable row level security;

create policy customers_select on customers for select to authenticated using (
  auth_user_id = (select auth.uid())
  or (select private.is_customer_staff())
  or exists (select 1 from customer_orders o where o.customer_id = customers.id and private.can_see_service(o.service)));

create policy corders_select on customer_orders for select to authenticated using (
  customer_id = (select private.current_customer_id()) or private.can_see_service(service));

-- the sub-select is itself filtered by customer_orders' policy, so visibility follows the order
create policy cofiles_select on customer_order_files for select to authenticated using (
  exists (select 1 from customer_orders o where o.id = customer_order_files.order_id));

create policy previews_select on work_previews for select to authenticated using (private.can_access_work(work_id));

create policy cmsg_select on customer_messages for select to authenticated using (
  customer_id = (select private.current_customer_id()) or (select private.is_customer_staff()));

create policy cinv_select on customer_invoices for select to authenticated using (
  (customer_id = (select private.current_customer_id()) and issued_at is not null)
  or (select private.is_customer_staff()));

create policy cnotif_select on customer_notifications for select to authenticated using (
  customer_id = (select private.current_customer_id()));

-- ---------- STORAGE ----------
--   customer-uploads/{customer_id}/{order_id}/{file}   customer's artwork / references
--   customer-previews/{work_id}/{file}                 watermarked before/after JPEGs
insert into storage.buckets (id, name, public) values
  ('customer-uploads','customer-uploads', false),
  ('customer-previews','customer-previews', false)
on conflict (id) do nothing;

create policy qcd_custup_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'customer-uploads' and (storage.foldername(name))[1] = private.current_customer_id()::text);
create policy qcd_custup_select on storage.objects for select to authenticated using (
  bucket_id = 'customer-uploads'
  and ((storage.foldername(name))[1] = private.current_customer_id()::text or private.is_order_staff()));

create policy qcd_prev_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'customer-previews' and private.can_access_work((storage.foldername(name))[1]::uuid));
create policy qcd_prev_select on storage.objects for select to authenticated using (
  bucket_id = 'customer-previews' and private.can_access_work((storage.foldername(name))[1]::uuid));

-- ============================================================================
-- FUNCTIONS
-- ============================================================================

-- ---------- CUSTOMER: place an order ----------
-- The browser uploads the files first (to customer-uploads/{customer}/{order}/...) and then calls this.
create or replace function public.place_customer_order(
  p_id uuid, p_name text, p_service text, p_speed text, p_instructions text, p_specs jsonb, p_files jsonb)
returns text language plpgsql security definer set search_path = public, private as $$
declare v_c uuid := private.current_customer_id(); v_no text; v_f jsonb; v_dept uuid; v_name text;
begin
  if v_c is null then raise exception 'Please sign in as a customer to place an order.'; end if;
  if p_id is null then raise exception 'Missing order reference.'; end if;
  v_name := trim(coalesce(p_name, ''));
  if v_name = '' then raise exception 'Please enter an order name.'; end if;
  if length(v_name) > 120 then raise exception 'Order name is too long (max 120 characters).'; end if;
  if p_service not in ('vector','embroidery') then raise exception 'Choose Vector or Embroidery.'; end if;
  if p_speed not in ('regular','rush') then raise exception 'Choose Regular or Rush.'; end if;
  if length(coalesce(p_specs, '{}'::jsonb)::text) > 6000 then raise exception 'Order details are too long.'; end if;
  if jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 50 then raise exception 'You can attach up to 50 files per order.'; end if;

  insert into customer_orders (id, customer_id, order_name, service, speed, instructions, specs)
  values (p_id, v_c, v_name, p_service, p_speed, nullif(trim(coalesce(p_instructions, '')), ''), coalesce(p_specs, '{}'::jsonb))
  returning order_no into v_no;

  for v_f in select value from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    if coalesce(v_f->>'path', '') not like (v_c::text || '/' || p_id::text || '/%') then
      raise exception 'Invalid file reference.'; end if;
    insert into customer_order_files (order_id, storage_path, file_name, file_size, mime)
    values (p_id, v_f->>'path', coalesce(nullif(v_f->>'name', ''), 'file'), nullif(v_f->>'size', '')::bigint, v_f->>'mime');
  end loop;

  -- ONLY Admin and the Head of that service receive the new order
  v_dept := private.service_department(p_service);
  perform private.notify_admins(null, 'system', 'New customer order',
    v_no || ' · ' || v_name || ' (' || p_service || ', ' || p_speed || ') is waiting to be assigned.', null);
  perform private.notify_heads(v_dept, null, 'system', 'New customer order',
    v_no || ' · ' || v_name || ' (' || p_service || ', ' || p_speed || ') is waiting to be assigned.', null);
  return v_no;
end $$;

-- ---------- STAFF: edit an order for a customer (Sales / Admin) ----------
-- Customers cannot change an order after submitting. They contact Sales with their Order ID.
create or replace function public.edit_customer_order(
  p_order uuid, p_name text, p_speed text, p_instructions text, p_specs jsonb)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_o customer_orders;
begin
  if not private.is_customer_staff() then raise exception 'Only Sales or Admin can change a customer order.'; end if;
  select * into v_o from customer_orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.status in ('completed','cancelled') then raise exception 'This order is closed and cannot be changed.'; end if;
  if trim(coalesce(p_name, '')) = '' then raise exception 'Order name is required.'; end if;
  if p_speed not in ('regular','rush') then raise exception 'Choose Regular or Rush.'; end if;

  update customer_orders set order_name = trim(p_name), speed = p_speed,
      instructions = nullif(trim(coalesce(p_instructions, '')), ''), specs = coalesce(p_specs, '{}'::jsonb)
   where id = p_order;
  if v_o.work_id is not null then
    update work_orders set design_name = trim(p_name),
        notes = private.build_order_notes(p_speed, nullif(trim(coalesce(p_instructions, '')), ''), coalesce(p_specs, '{}'::jsonb)),
        priority = case when p_speed = 'rush' then 'high'::work_priority else 'normal'::work_priority end
     where id = v_o.work_id and status not in ('success','cancelled','archived');
    perform private.notify_user((select current_assignee from work_orders where id = v_o.work_id), 'system',
      'Order details updated', 'Sales updated the details of ' || v_o.order_no || '. Please re-read the notes.', v_o.work_id);
  end if;
  perform private.log_action('edit_customer_order', 'customer_order', p_order::text, jsonb_build_object('order_no', v_o.order_no));
end $$;

create or replace function public.set_customer_order_price(p_order uuid, p_amount numeric, p_currency text default 'USD')
returns void language plpgsql security definer set search_path = public, private as $$
declare v_o customer_orders; v_inv customer_invoices;
begin
  if not private.is_customer_staff() then raise exception 'Only Sales or Admin can set the price.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Enter a valid price.'; end if;
  select * into v_o from customer_orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.status = 'cancelled' then raise exception 'This order was cancelled.'; end if;

  update customer_orders set price = p_amount, currency = coalesce(nullif(trim(p_currency), ''), 'USD') where id = p_order;

  -- if the customer already approved and the invoice was waiting for a price, issue it now
  select * into v_inv from customer_invoices where order_id = p_order;
  if found then
    update customer_invoices set amount = p_amount, currency = coalesce(nullif(trim(p_currency), ''), 'USD'),
        issued_at = coalesce(issued_at, now()) where id = v_inv.id;
    if v_inv.issued_at is null then
      perform private.notify_customer(v_o.customer_id, p_order, 'Your invoice is ready',
        'Invoice ' || v_inv.invoice_no || ' for order ' || v_o.order_no || ' is now in your Invoices tab.');
    end if;
  end if;
  perform private.log_action('set_order_price', 'customer_order', p_order::text, jsonb_build_object('order_no', v_o.order_no, 'amount', p_amount));
end $$;

create or replace function public.cancel_customer_order(p_order uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_o customer_orders;
begin
  if not private.is_customer_staff() then raise exception 'Only Sales or Admin can cancel a customer order.'; end if;
  select * into v_o from customer_orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.status in ('completed','cancelled') then raise exception 'This order is already closed.'; end if;
  update customer_orders set status = 'cancelled' where id = p_order;
  if v_o.work_id is not null then
    update work_orders set status = 'cancelled' where id = v_o.work_id and status not in ('success','cancelled','archived');
  end if;
  perform private.notify_customer(v_o.customer_id, p_order, 'Order cancelled',
    'Order ' || v_o.order_no || ' was cancelled.' || case when nullif(trim(coalesce(p_reason, '')), '') is not null then ' Reason: ' || trim(p_reason) else '' end);
  perform private.log_action('cancel_customer_order', 'customer_order', p_order::text, jsonb_build_object('order_no', v_o.order_no));
end $$;

-- ---------- ADMIN / HEAD: assign the order to an artist or digitizer ----------
-- Creates the production work order (same Order ID) and links it. The API route then copies the customer's files.
create or replace function public.assign_customer_order(p_order uuid, p_assignee uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare v_o customer_orders; v_dept uuid; v_wid uuid; v_role user_role := private.current_role_name();
begin
  if not (private.is_admin() or private.is_head()) then raise exception 'Only Admin or a Department Head can assign customer orders.'; end if;
  select * into v_o from customer_orders where id = p_order for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.work_id is not null then raise exception 'This order has already been assigned.'; end if;
  if v_o.status <> 'submitted' then raise exception 'Only submitted orders can be assigned.'; end if;
  if (v_role = 'head_vector' and v_o.service <> 'vector') or (v_role = 'head_digitizing' and v_o.service <> 'embroidery') then
    raise exception 'This order belongs to the other department.'; end if;

  v_dept := private.service_department(v_o.service);

  v_wid := public.create_work_order(
    v_dept,
    case v_o.service when 'vector' then 'Vector Conversion' else 'Embroidery Digitizing' end,
    case when v_o.speed = 'rush' then 'high'::work_priority else 'normal'::work_priority end,
    v_o.order_no, v_o.order_name, null, private.build_order_notes(v_o.speed, v_o.instructions, v_o.specs), null, null,
    case v_o.service when 'vector' then array['AI','JPG','PDF','EPS','SVG'] else array['DST','PES','JPG'] end,
    p_assignee);

  update customer_orders set work_id = v_wid where id = p_order;
  perform private.log_action('assign_customer_order', 'customer_order', p_order::text,
    jsonb_build_object('order_no', v_o.order_no, 'work_id', v_wid, 'assigned_to', p_assignee));
  return v_wid;
end $$;

-- ---------- ARTIST / HEAD: choose the before/after preview the customer will see ----------
-- Vector Artists pick it themselves; for digitizing work Admin / the Head picks it.
create or replace function public.set_customer_preview(p_work_id uuid, p_before text, p_after text)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_o customer_orders; v_ok boolean;
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  select * into v_o from customer_orders where work_id = p_work_id;
  if not found then raise exception 'This work is not linked to a customer order.'; end if;
  if v_o.status in ('completed','cancelled') then raise exception 'This order is closed.'; end if;
  v_ok := private.manages_work(p_work_id) or exists (
    select 1 from work_orders wo where wo.id = p_work_id and wo.deleted_at is null and wo.current_assignee = v_me
      and wo.started_at is not null and private.current_role_name() = 'vector_artist');
  if not v_ok then raise exception 'Only the Vector Artist on this work, or Admin / the Head, can choose the customer preview.'; end if;
  if p_after is null or p_after not like (p_work_id::text || '/%') then raise exception 'Choose the AFTER image.'; end if;
  if p_before is not null and p_before not like (p_work_id::text || '/%') then raise exception 'Invalid BEFORE image.'; end if;

  insert into work_previews (work_id, before_path, after_path, set_by) values (p_work_id, p_before, p_after, v_me)
  on conflict (work_id) do update set before_path = excluded.before_path, after_path = excluded.after_path, set_by = v_me, set_at = now();
  perform private.log_action('set_customer_preview', 'work_order', p_work_id::text);
end $$;

-- ---------- ADMIN / HEAD: send the approved preview to the customer ----------
create or replace function public.send_preview_to_customer(p_work_id uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders; v_o customer_orders;
begin
  select * into v_w from work_orders where id = p_work_id and deleted_at is null;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'Only Admin or the department Head can send a preview to the customer.'; end if;
  select * into v_o from customer_orders where work_id = p_work_id for update;
  if not found then raise exception 'This work is not linked to a customer order.'; end if;
  if v_w.status <> 'success' then raise exception 'Approve the work (SUCCESS) before sending the preview.'; end if;
  if v_o.status not in ('submitted','preview_sent') then raise exception 'This order is not waiting for a preview.'; end if;
  if not exists (select 1 from work_previews where work_id = p_work_id) then
    raise exception 'Choose the before/after preview images first.'; end if;

  update customer_orders set status = 'preview_sent', preview_sent_at = now() where id = v_o.id;
  perform private.notify_customer(v_o.customer_id, v_o.id, 'Your preview is ready',
    'Please review the preview for order ' || v_o.order_no || ' and approve it to receive your files.');
  perform private.log_action('send_preview', 'customer_order', v_o.id::text, jsonb_build_object('order_no', v_o.order_no));
end $$;

-- ---------- CUSTOMER: approve (files unlock automatically) or ask for changes ----------
create or replace function public.customer_approve_order(p_order uuid)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_c uuid := private.current_customer_id(); v_o customer_orders; v_inv text; v_issued boolean;
begin
  if v_c is null then raise exception 'Not authenticated'; end if;
  select * into v_o from customer_orders where id = p_order and customer_id = v_c for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.status <> 'preview_sent' then raise exception 'This order is not waiting for your approval.'; end if;

  update customer_orders set status = 'completed', approved_at = now(), completed_at = now() where id = p_order;
  v_issued := v_o.price is not null;
  insert into customer_invoices (order_id, customer_id, amount, currency, issued_at)
  values (p_order, v_c, coalesce(v_o.price, 0), v_o.currency, case when v_issued then now() end)
  on conflict (order_id) do nothing
  returning invoice_no into v_inv;

  perform private.notify_customer(v_c, p_order, 'Order complete — your files are ready',
    'Order ' || v_o.order_no || ' is approved. Download your files from the order page.'
    || case when v_issued then ' Your invoice is in the Invoices tab.' else '' end);
  perform private.notify_admins(null, 'system', 'Customer approved ' || v_o.order_no,
    case when v_issued then 'Files were released and the invoice was issued.'
         else 'Files were released. Set the price on the order so the invoice can be issued.' end, v_o.work_id);
  perform private.notify_sales(null, 'system', 'Customer approved ' || v_o.order_no,
    case when v_issued then 'Files were released and the invoice was issued.'
         else 'Files were released. Set the price on the order so the invoice can be issued.' end, null);
  insert into audit_logs (user_id, action, entity_type, entity_id, metadata)
  values (null, 'customer_approve', 'customer_order', p_order::text, jsonb_build_object('order_no', v_o.order_no));
end $$;

create or replace function public.customer_request_changes(p_order uuid, p_comment text)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_c uuid := private.current_customer_id(); v_o customer_orders; v_name text;
begin
  if v_c is null then raise exception 'Not authenticated'; end if;
  if trim(coalesce(p_comment, '')) = '' then raise exception 'Please describe the changes you need.'; end if;
  select * into v_o from customer_orders where id = p_order and customer_id = v_c for update;
  if not found then raise exception 'Order not found.'; end if;
  if v_o.status <> 'preview_sent' then raise exception 'This order is not waiting for your review.'; end if;
  select full_name into v_name from customers where id = v_c;

  update customer_orders set status = 'changes_requested' where id = p_order;
  insert into customer_messages (customer_id, order_id, sender_kind, sender_name, body)
  values (v_c, p_order, 'customer', v_name, '[Changes requested for ' || v_o.order_no || '] ' || trim(p_comment));
  perform private.notify_admins(null, 'system', 'Customer requested changes',
    v_o.order_no || ': ' || left(trim(p_comment), 140), v_o.work_id);
  perform private.notify_heads(private.service_department(v_o.service), null, 'system', 'Customer requested changes',
    v_o.order_no || ': ' || left(trim(p_comment), 140), v_o.work_id);
  perform private.notify_sales(null, 'system', 'Customer requested changes', v_o.order_no || ': ' || left(trim(p_comment), 140), null);
end $$;

-- ---------- ADMIN / HEAD: send the work back to the artist after the customer asked for changes ----------
create or replace function public.reopen_work_for_customer_revision(p_work_id uuid, p_comment text)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_w work_orders; v_o customer_orders; v_next int;
begin
  if trim(coalesce(p_comment, '')) = '' then raise exception 'Add a short note for the artist.'; end if;
  select * into v_w from work_orders where id = p_work_id and deleted_at is null for update;
  if not found then raise exception 'Work order not found.'; end if;
  if not private.manages_work(p_work_id) then raise exception 'You do not have permission to change this work.'; end if;
  select * into v_o from customer_orders where work_id = p_work_id for update;
  if not found or v_o.status <> 'changes_requested' then raise exception 'The customer has not requested changes on this order.'; end if;
  if v_w.status <> 'success' then raise exception 'This work is not in a state that can be reopened.'; end if;

  select coalesce(max(revision_number), 0) + 1 into v_next from revisions where work_id = p_work_id;
  insert into revisions (work_id, revision_number, requested_by, assigned_to, reason, comment)
  values (p_work_id, v_next, private.current_profile_id(), v_w.current_assignee, 'client_requirement_missed', trim(p_comment));
  update work_orders set status = 'revision_requested', revision_requested_at = now(), revision_count = revision_count + 1,
      completed_at = null, approved_by = null, final_version = null where id = p_work_id;
  update customer_orders set status = 'submitted', preview_sent_at = null where id = v_o.id;
  perform private.notify_user(v_w.current_assignee, 'revision_requested', 'Revision Requested',
    'Order ' || v_w.order_number || ': ' || left(trim(p_comment), 120), p_work_id);
  perform private.log_action('reopen_for_customer', 'work_order', p_work_id::text, jsonb_build_object('revision_number', v_next));
end $$;

-- ---------- CHAT (customer <-> Sales / Admin) ----------
create or replace function public.send_customer_message(p_customer uuid, p_body text, p_order uuid default null)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare v_cust uuid := private.current_customer_id(); v_me uuid := private.current_profile_id(); v_id uuid;
        v_target uuid; v_name text; v_no text; v_recent boolean;
begin
  if trim(coalesce(p_body, '')) = '' then raise exception 'Type a message first.'; end if;
  if length(p_body) > 4000 then raise exception 'Message is too long.'; end if;

  if v_cust is not null then
    v_target := v_cust;
    select full_name into v_name from customers where id = v_cust;
  elsif private.is_customer_staff() then
    if p_customer is null then raise exception 'Choose a customer.'; end if;
    v_target := p_customer;
    select display_name into v_name from profiles where id = v_me;
  else raise exception 'You cannot send customer messages.';
  end if;

  if p_order is not null and not exists (select 1 from customer_orders where id = p_order and customer_id = v_target) then
    raise exception 'That order does not belong to this customer.'; end if;
  if not exists (select 1 from customers where id = v_target) then raise exception 'Customer not found.'; end if;
  select order_no into v_no from customer_orders where id = p_order;

  if v_cust is not null then
    -- notify Sales/Admin, but not for every line of a fast conversation
    select exists (select 1 from customer_messages where customer_id = v_target and sender_kind = 'customer'
                    and read_by_staff_at is null and created_at > now() - interval '15 minutes') into v_recent;
    insert into customer_messages (customer_id, order_id, sender_kind, sender_name, body)
    values (v_target, p_order, 'customer', v_name, trim(p_body)) returning id into v_id;
    if not v_recent then
      perform private.notify_admins(null, 'message', 'Customer message', v_name || ': ' || left(trim(p_body), 100), null);
      perform private.notify_sales(null, 'message', 'Customer message', v_name || ': ' || left(trim(p_body), 100), null);
    end if;
  else
    insert into customer_messages (customer_id, order_id, sender_kind, sender_profile_id, sender_name, body)
    values (v_target, p_order, 'staff', v_me, v_name, trim(p_body)) returning id into v_id;
    perform private.notify_customer(v_target, p_order, 'New message from Quality Care', left(trim(p_body), 140));
  end if;
  return v_id;
end $$;

create or replace function public.mark_customer_thread_read(p_customer uuid default null)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_cust uuid := private.current_customer_id();
begin
  if v_cust is not null then
    update customer_messages set read_by_customer_at = now()
     where customer_id = v_cust and sender_kind = 'staff' and read_by_customer_at is null;
  elsif private.is_customer_staff() and p_customer is not null then
    update customer_messages set read_by_staff_at = now()
     where customer_id = p_customer and sender_kind = 'customer' and read_by_staff_at is null;
  end if;
end $$;

create or replace function public.mark_customer_notifications_read()
returns void language sql security definer set search_path = public, private as $$
  update customer_notifications set read = true where customer_id = private.current_customer_id() and read = false $$;

-- staff inbox: every customer with their last message and unread count
create or replace function public.get_customer_threads()
returns table (customer_id uuid, full_name text, company text, email text, last_body text, last_at timestamptz, unread bigint)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
begin
  if not private.is_customer_staff() then raise exception 'Only Sales or Admin can open customer chats.'; end if;
  return query
    select c.id, c.full_name, c.company, c.email, lm.body, lm.created_at,
           (select count(*) from customer_messages m where m.customer_id = c.id and m.sender_kind = 'customer' and m.read_by_staff_at is null)
      from customers c
      left join lateral (select m.body, m.created_at from customer_messages m where m.customer_id = c.id order by m.created_at desc limit 1) lm on true
     where c.status = 'active'
     order by lm.created_at desc nulls last, c.full_name;
end $$;

-- ============================================================================
-- HARDENING + REALTIME  (same pattern as 0007)
-- ============================================================================
revoke all on customers, customer_orders, customer_order_files, work_previews, customer_messages,
  customer_invoices, customer_notifications from anon;
revoke insert, update, delete on customers, customer_orders, customer_order_files, work_previews, customer_messages,
  customer_invoices, customer_notifications from authenticated;
grant select on customers, customer_orders, customer_order_files, work_previews, customer_messages,
  customer_invoices, customer_notifications to authenticated;

revoke all on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on all functions in schema private to authenticated, service_role;

alter publication supabase_realtime add table customer_orders, customer_messages, customer_invoices,
  customer_notifications, work_previews;
