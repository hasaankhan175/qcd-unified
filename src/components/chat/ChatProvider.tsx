"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { friendlyError, safeFileName } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import type { Profile, UserRole } from "@/lib/database.types";

export interface Conv {
  id: string; type: "direct" | "group"; title: string | null; other_id: string | null; other_name: string | null;
  other_role: UserRole | null; other_avatar: string | null; last_message: string | null; last_message_at: string | null;
  last_sender_id: string | null; unread: number; member_count: number;
}
export interface Msg {
  id: string; conversation_id: string; sender_id: string; message: string | null; attachment_path: string | null;
  attachment_name: string | null; reply_to_id: string | null; created_at: string;
}
export interface Member { id: string; display_name: string; role: UserRole; avatar_url: string | null; last_read_at: string | null }
export interface DirEntry { id: string; display_name: string; role: UserRole; department_id: string | null; avatar_url: string | null }

interface ChatCtx {
  me: Profile; conversations: Conv[]; unreadTotal: number; activeId: string | null; messages: Msg[]; members: Member[];
  hasMore: boolean; directory: DirEntry[]; panelOpen: boolean; setPanelOpen: (v: boolean) => void;
  openConversation: (id: string | null) => Promise<void>; loadMore: () => Promise<void>;
  send: (o: { text: string; file?: File | null; replyTo?: string | null }) => Promise<boolean>;
  startDirect: (otherId: string) => Promise<void>; createGroup: (title: string, ids: string[]) => Promise<void>;
  loadDirectory: () => Promise<void>; searchMessages: (q: string) => Promise<{ id: string; conversation_id: string; message: string; created_at: string }[]>;
  attachmentUrl: (path: string) => Promise<string | null>;
}
const Ctx = createContext<ChatCtx | null>(null);
export const useChat = () => { const c = useContext(Ctx); if (!c) throw new Error("useChat outside ChatProvider"); return c; };

const PAGE = 40;

export function ChatProvider({ me, children }: { me: Profile; children: React.ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [conversations, setConversations] = useState<Conv[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [directory, setDirectory] = useState<DirEntry[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const activeRef = useRef<string | null>(null);
  const reloadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urlCache = useRef(new Map<string, { url: string; at: number }>());

  const loadConversations = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_my_conversations");
    if (error) return;
    setConversations(((data as any[]) ?? []).map((c) => ({ ...c, unread: Number(c.unread), member_count: Number(c.member_count) })));
  }, [supabase]);
  const scheduleReload = useCallback(() => {
    if (reloadTimer.current) clearTimeout(reloadTimer.current);
    reloadTimer.current = setTimeout(loadConversations, 400);
  }, [loadConversations]);

  const markRead = useCallback(async (id: string) => {
    await supabase.rpc("mark_conversation_read", { p_conversation: id });
    setConversations((p) => p.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  }, [supabase]);

  const loadMembers = useCallback(async (id: string) => {
    const { data } = await supabase.rpc("get_conversation_members", { p_conversation: id });
    if (activeRef.current === id) setMembers((data as Member[]) ?? []);
  }, [supabase]);

  const openConversation = useCallback(async (id: string | null) => {
    activeRef.current = id; setActiveId(id); setMessages([]); setMembers([]); setHasMore(false);
    if (!id) return;
    const { data } = await supabase.from("messages").select("*").eq("conversation_id", id).order("created_at", { ascending: false }).limit(PAGE);
    if (activeRef.current !== id) return;
    const rows = ((data as Msg[]) ?? []).reverse();
    setMessages(rows); setHasMore((data?.length ?? 0) === PAGE);
    loadMembers(id); markRead(id);
  }, [supabase, loadMembers, markRead]);

  const loadMore = useCallback(async () => {
    const id = activeRef.current; const first = messages[0];
    if (!id || !first) return;
    const { data } = await supabase.from("messages").select("*").eq("conversation_id", id)
      .lt("created_at", first.created_at).order("created_at", { ascending: false }).limit(PAGE);
    setMessages((p) => [...((data as Msg[]) ?? []).reverse(), ...p]);
    setHasMore((data?.length ?? 0) === PAGE);
  }, [supabase, messages]);

  // ONE realtime subscription for all conversations (Realtime applies chat RLS per member)
  useEffect(() => {
    loadConversations();
    const ch = supabase.channel(`chat:${me.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
        const m = p.new as Msg;
        if (m.conversation_id === activeRef.current) {
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          if (m.sender_id !== me.id && document.visibilityState === "visible") { markRead(m.conversation_id); loadMembers(m.conversation_id); }
        }
        scheduleReload();
      }).subscribe();
    return () => { supabase.removeChannel(ch); if (reloadTimer.current) clearTimeout(reloadTimer.current); };
  }, [supabase, me.id, loadConversations, scheduleReload, markRead, loadMembers]);

  const send: ChatCtx["send"] = useCallback(async ({ text, file, replyTo }) => {
    const id = activeRef.current;
    if (!id || (!text.trim() && !file)) return false;
    let attachment_path: string | null = null, attachment_name: string | null = null;
    if (file) {
      if (file.size > 25 * 1024 * 1024) { toast.error("Attachments can be up to 25 MB."); return false; }
      const path = `${id}/${Date.now()}-${safeFileName(file.name)}`;
      const up = await supabase.storage.from("chat-attachments").upload(path, file);
      if (up.error) { toast.error("File upload failed. Please try again."); return false; }
      attachment_path = path; attachment_name = file.name;
    }
    const { data, error } = await supabase.from("messages").insert({
      conversation_id: id, sender_id: me.id, message: text.trim() || null, attachment_path, attachment_name, reply_to_id: replyTo ?? null,
    }).select().single();
    if (error) { toast.error(friendlyError(error, "Message could not be sent.")); return false; }
    setMessages((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data as Msg]));
    scheduleReload();
    return true;
  }, [supabase, me.id, toast, scheduleReload]);

  const startDirect = useCallback(async (otherId: string) => {
    const { data, error } = await supabase.rpc("get_or_create_direct_conversation", { p_other: otherId });
    if (error) { toast.error(friendlyError(error)); return; }
    await loadConversations(); await openConversation(data as string);
  }, [supabase, toast, loadConversations, openConversation]);

  const createGroup = useCallback(async (title: string, ids: string[]) => {
    const { data, error } = await supabase.rpc("create_group_conversation", { p_title: title, p_member_ids: ids });
    if (error) { toast.error(friendlyError(error)); return; }
    await loadConversations(); await openConversation(data as string);
  }, [supabase, toast, loadConversations, openConversation]);

  const loadDirectory = useCallback(async () => {
    if (directory.length) return;
    const { data } = await supabase.rpc("get_chat_directory");
    setDirectory((data as DirEntry[]) ?? []);
  }, [supabase, directory.length]);

  const searchMessages: ChatCtx["searchMessages"] = useCallback(async (q) => {
    const { data } = await supabase.from("messages").select("id,conversation_id,message,created_at").ilike("message", `%${q}%`)
      .order("created_at", { ascending: false }).limit(12);
    return (data as any[]) ?? [];
  }, [supabase]);

  const attachmentUrl = useCallback(async (path: string) => {
    const hit = urlCache.current.get(path);
    if (hit && Date.now() - hit.at < 45 * 60 * 1000) return hit.url;
    const { data } = await supabase.storage.from("chat-attachments").createSignedUrl(path, 3600);
    if (!data?.signedUrl) return null;
    urlCache.current.set(path, { url: data.signedUrl, at: Date.now() });
    return data.signedUrl;
  }, [supabase]);

  const unreadTotal = useMemo(() => conversations.reduce((s, c) => s + c.unread, 0), [conversations]);

  const value: ChatCtx = {
    me, conversations, unreadTotal, activeId, messages, members, hasMore, directory, panelOpen, setPanelOpen,
    openConversation, loadMore, send, startDirect, createGroup, loadDirectory, searchMessages, attachmentUrl,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
