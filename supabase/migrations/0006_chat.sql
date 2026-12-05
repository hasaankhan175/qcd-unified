-- ============================================================================
-- 0006 CHAT — conversations are created through functions (atomic, permission
-- checked). Everyone in a conversation can see exactly who is in it.
-- ============================================================================

-- Who the caller may message: admin/heads -> everyone; employees -> admin, heads, own department
create or replace function public.get_chat_directory()
returns table (id uuid, display_name text, role user_role, department_id uuid, avatar_url text)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare v_me uuid := private.current_profile_id(); v_role user_role := private.current_role_name(); v_dept uuid := private.current_department_id();
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  return query select p.id, p.display_name, p.role, p.department_id, p.avatar_url from profiles p
   where p.status = 'active' and p.id <> v_me
     and (v_role in ('admin','head_vector','head_digitizing')
          or p.role in ('admin','head_vector','head_digitizing') or p.department_id = v_dept)
   order by p.display_name;
end $$;

create or replace function public.get_or_create_direct_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_key text; v_id uuid;
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  if p_other = v_me then raise exception 'You cannot message yourself.'; end if;
  if not exists (select 1 from public.get_chat_directory() d where d.id = p_other) then
    raise exception 'You cannot message this person.'; end if;
  v_key := least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text);
  select id into v_id from conversations where direct_key = v_key;
  if v_id is null then
    insert into conversations (type, created_by, direct_key) values ('direct', v_me, v_key)
      on conflict (direct_key) do nothing returning id into v_id;
    if v_id is null then select id into v_id from conversations where direct_key = v_key;
    else insert into conversation_members (conversation_id, user_id) values (v_id, v_me), (v_id, p_other); end if;
  end if;
  return v_id;
end $$;

create or replace function public.create_group_conversation(p_title text, p_member_ids uuid[])
returns uuid language plpgsql security definer set search_path = public, private as $$
declare v_me uuid := private.current_profile_id(); v_id uuid; v_ids uuid[];
begin
  if not (private.is_admin() or private.is_head()) then raise exception 'Only Admin or a Head can create group messages.'; end if;
  select array_agg(d.id) into v_ids from public.get_chat_directory() d where d.id = any (p_member_ids);
  if v_ids is null or array_length(v_ids, 1) < 1 then raise exception 'Select at least one recipient.'; end if;
  if array_length(v_ids, 1) > 500 then raise exception 'A group can have at most 500 people.'; end if;
  insert into conversations (type, title, created_by) values ('group', nullif(trim(coalesce(p_title,'')), ''), v_me) returning id into v_id;
  insert into conversation_members (conversation_id, user_id) select v_id, v_me;
  insert into conversation_members (conversation_id, user_id) select v_id, x from unnest(v_ids) x;
  return v_id;
end $$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language sql security definer set search_path = public, private as $$
  update conversation_members set last_read_at = now()
   where conversation_id = p_conversation and user_id = private.current_profile_id() $$;

-- Conversation list: for direct chats the "other person" is returned so both sides see who is talking to whom
create or replace function public.get_my_conversations()
returns table (id uuid, type conversation_type, title text, other_id uuid, other_name text, other_role user_role,
               other_avatar text, last_message text, last_message_at timestamptz, last_sender_id uuid,
               unread bigint, member_count bigint)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
declare v_me uuid := private.current_profile_id();
begin
  if v_me is null then raise exception 'Not authenticated'; end if;
  return query
  select c.id, c.type, c.title, o.user_id, p.display_name, p.role, p.avatar_url,
         coalesce(lm.message, case when lm.attachment_name is not null then 'Attachment: ' || lm.attachment_name end),
         coalesce(lm.created_at, c.created_at), lm.sender_id,
         (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> v_me
            and m.created_at > coalesce(cm.last_read_at, '-infinity'::timestamptz)),
         (select count(*) from conversation_members x where x.conversation_id = c.id)
  from conversation_members cm
  join conversations c on c.id = cm.conversation_id
  left join lateral (select x.user_id from conversation_members x
                     where x.conversation_id = c.id and x.user_id <> v_me and c.type = 'direct' limit 1) o on true
  left join profiles p on p.id = o.user_id
  left join lateral (select m.message, m.attachment_name, m.created_at, m.sender_id from messages m
                     where m.conversation_id = c.id order by m.created_at desc limit 1) lm on true
  where cm.user_id = v_me
  order by coalesce(lm.created_at, c.created_at) desc limit 150;
end $$;

-- Everyone who is in a conversation (shown in the chat header so both sides see who is talking to whom)
create or replace function public.get_conversation_members(p_conversation uuid)
returns table (id uuid, display_name text, role user_role, avatar_url text, last_read_at timestamptz)
language plpgsql stable security definer set search_path = public, private as $$
#variable_conflict use_column
begin
  if not private.is_conversation_member(p_conversation) then raise exception 'You are not part of this conversation.'; end if;
  return query select p.id, p.display_name, p.role, p.avatar_url, cm.last_read_at
    from conversation_members cm join profiles p on p.id = cm.user_id
   where cm.conversation_id = p_conversation order by p.display_name;
end $$;

-- every new message notifies the other members (bell + sound) and marks it read for the sender
create or replace function private.on_message_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_c conversations; v_sender text;
begin
  select * into v_c from conversations where id = new.conversation_id;
  select display_name into v_sender from profiles where id = new.sender_id;
  insert into notifications (recipient_id, type, title, message)
  select cm.user_id,
         case when v_c.type = 'group' then 'group_message'::notification_type else 'message'::notification_type end,
         case when v_c.type = 'group' then coalesce(v_c.title, 'Group') || ' · ' || v_sender else v_sender end,
         left(coalesce(new.message, 'Sent an attachment'), 140)
  from conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id <> new.sender_id;
  update conversation_members set last_read_at = now()
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end $$;
create trigger trg_messages_notify after insert on messages for each row execute function private.on_message_insert();
