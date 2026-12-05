"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, Download, Paperclip, Plus, Reply, Search, Send, Smile, Users, X } from "lucide-react";
import { format, isToday } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import { useChat, type Conv, type DirEntry, type Msg } from "@/components/chat/ChatProvider";
import { useOnline } from "@/components/layout/PresenceProvider";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ROLE_LABELS, isManager } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { Department } from "@/lib/database.types";

const EMOJI = ["😀","😂","😊","😍","👍","🙏","👏","🔥","✅","❌","⚠️","⏰","🎉","💯","🤝","👀","😅","🤔","😎","💪","📎","📌","🚀","❤️"];

const convName = (c: Conv) => (c.type === "direct" ? c.other_name ?? "Unknown" : c.title ?? "Group");
const when = (iso: string | null) => (iso ? (isToday(new Date(iso)) ? format(new Date(iso), "h:mm a") : format(new Date(iso), "MMM d")) : "");

export function ChatView({ variant }: { variant: "panel" | "page" }) {
  const chat = useChat();
  const online = useOnline();
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<{ id: string; conversation_id: string; message: string; created_at: string }[]>([]);
  const [newOpen, setNewOpen] = useState(false);
  const active = chat.conversations.find((c) => c.id === chat.activeId) ?? null;
  const showList = variant === "page" ? true : !chat.activeId;
  const showThread = variant === "page" ? true : !!chat.activeId;

  useEffect(() => { if (search.trim().length >= 2) chat.loadDirectory(); }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (search.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => setHits(await chat.searchMessages(search.trim().replace(/[%,()*\\]/g, " "))), 300);
    return () => clearTimeout(t);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = search.trim().toLowerCase();
  const convs = q ? chat.conversations.filter((c) => convName(c).toLowerCase().includes(q) || (c.last_message ?? "").toLowerCase().includes(q)) : chat.conversations;
  const people = q.length >= 2 ? chat.directory.filter((d) => d.display_name.toLowerCase().includes(q) && !chat.conversations.some((c) => c.other_id === d.id)).slice(0, 5) : [];

  return (
    <div className={cn("flex h-full min-h-0 bg-surface", variant === "page" && "overflow-hidden rounded-md border border-border-subtle")}>
      {showList && (
        <div className={cn("flex min-h-0 flex-col", variant === "page" ? "w-full border-r border-border-subtle md:w-80" : "w-full", variant === "page" && chat.activeId && "hidden md:flex")}>
          <div className="flex items-center justify-between border-b border-border-subtle px-3 py-3">
            <h2 className="text-sm font-semibold">Messages</h2>
            <button onClick={() => { chat.loadDirectory(); setNewOpen(true); }} aria-label="New message" className="rounded-sm p-1 text-text-secondary hover:bg-surface-2 hover:text-accent"><Plus className="h-4 w-4" /></button>
          </div>
          <div className="flex items-center gap-2 border-b border-border-subtle px-3 py-2">
            <Search className="h-3.5 w-3.5 text-text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search people, messages, chats" className="flex-1 bg-transparent text-xs outline-none placeholder:text-text-muted" />
            {search && <button onClick={() => setSearch("")}><X className="h-3 w-3 text-text-muted" /></button>}
          </div>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
            {convs.map((c) => (
              <button key={c.id} onClick={() => { chat.openConversation(c.id); setSearch(""); }}
                className={cn("flex w-full items-center gap-3 border-b border-border-subtle px-3 py-3 text-left hover:bg-surface-2", c.id === chat.activeId && "bg-surface-2")}>
                <div className="relative">
                  {c.type === "group" ? <div className="flex h-9 w-9 items-center justify-center rounded-full bg-accent-soft text-accent"><Users className="h-4 w-4" /></div>
                    : <Avatar name={c.other_name ?? "?"} src={c.other_avatar} size={36} />}
                  {c.type === "direct" && c.other_id && online.has(c.other_id) && <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-surface bg-status-success" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-medium text-text-primary">{convName(c)}</p>
                    <span className="shrink-0 text-[10px] text-text-muted">{when(c.last_message_at)}</span>
                  </div>
                  <p className="truncate text-[10px] text-text-muted">
                    {c.type === "direct" && c.other_role ? ROLE_LABELS[c.other_role] : `${c.member_count} people`}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[11px] text-text-secondary">{c.last_message ?? "No messages yet"}</p>
                    {c.unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">{c.unread}</span>}
                  </div>
                </div>
              </button>
            ))}
            {people.length > 0 && <Label>People</Label>}
            {people.map((d) => (
              <button key={d.id} onClick={() => { chat.startDirect(d.id); setSearch(""); }} className="flex w-full items-center gap-3 border-b border-border-subtle px-3 py-2.5 text-left hover:bg-surface-2">
                <Avatar name={d.display_name} src={d.avatar_url} size={28} />
                <span className="text-xs"><span className="font-medium">{d.display_name}</span> <span className="text-text-muted">· {ROLE_LABELS[d.role]}</span></span>
              </button>
            ))}
            {hits.length > 0 && <Label>Messages</Label>}
            {hits.map((h) => (
              <button key={h.id} onClick={() => { chat.openConversation(h.conversation_id); setSearch(""); }} className="block w-full border-b border-border-subtle px-3 py-2.5 text-left hover:bg-surface-2">
                <p className="truncate text-xs text-text-secondary">{h.message}</p>
                <p className="text-[10px] text-text-muted">{when(h.created_at)}</p>
              </button>
            ))}
            {!convs.length && !people.length && !hits.length && <p className="p-6 text-center text-xs text-text-muted">{q ? "No matches." : "No conversations yet. Tap + to start one."}</p>}
          </div>
        </div>
      )}

      {showThread && (
        <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", variant === "page" && !chat.activeId && "hidden md:flex")}>
          {active ? <Thread conv={active} variant={variant} /> : <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-text-muted">Select a conversation to start chatting.</div>}
        </div>
      )}
      {newOpen && <NewChat onClose={() => setNewOpen(false)} />}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <p className="bg-surface-2 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{children}</p>;

/** Both sides always see exactly who is talking to whom. */
function Thread({ conv, variant }: { conv: Conv; variant: "panel" | "page" }) {
  const chat = useChat();
  const online = useOnline();
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [replyTo, setReplyTo] = useState<Msg | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const byId = useMemo(() => new Map(chat.members.map((m) => [m.id, m])), [chat.members]);
  const msgById = useMemo(() => new Map(chat.messages.map((m) => [m.id, m])), [chat.messages]);
  const other = conv.type === "direct" ? chat.members.find((m) => m.id !== chat.me.id) : null;

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [chat.messages.length, conv.id]);
  useEffect(() => { setReplyTo(null); setText(""); setFile(null); }, [conv.id]);

  const lastOwn = [...chat.messages].reverse().find((m) => m.sender_id === chat.me.id);
  const seen = conv.type === "direct" && other?.last_read_at && lastOwn && new Date(other.last_read_at) >= new Date(lastOwn.created_at);

  async function submit() {
    if (sending || (!text.trim() && !file)) return;
    setSending(true);
    const ok = await chat.send({ text, file, replyTo: replyTo?.id });
    setSending(false);
    if (ok) { setText(""); setFile(null); setReplyTo(null); setEmojiOpen(false); }
  }

  return (
    <>
      <div className="border-b border-border-subtle px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button onClick={() => chat.openConversation(null)} aria-label="Back" className={cn("rounded-sm p-1 text-text-secondary hover:bg-surface-2", variant === "page" && "md:hidden")}><ArrowLeft className="h-4 w-4" /></button>
          {conv.type === "direct" ? (
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <Person name={chat.me.display_name} role={ROLE_LABELS[chat.me.role]} avatar={chat.me.avatar_url} you />
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-accent" />
              <Person name={conv.other_name ?? "?"} role={conv.other_role ? ROLE_LABELS[conv.other_role] : ""} avatar={conv.other_avatar} online={!!conv.other_id && online.has(conv.other_id)} />
            </div>
          ) : (
            <button onClick={() => setShowMembers((s) => !s)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent"><Users className="h-4 w-4" /></div>
              <div className="min-w-0"><p className="truncate text-xs font-semibold">{conv.title ?? "Group"}</p><p className="text-[10px] text-text-muted">{conv.member_count} people · tap to see who</p></div>
            </button>
          )}
        </div>
        {conv.type === "group" && showMembers && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chat.members.map((m) => (
              <span key={m.id} className="rounded-sm bg-surface-2 px-2 py-1 text-[10px]">
                <span className="font-medium">{m.id === chat.me.id ? `${m.display_name} (you)` : m.display_name}</span> <span className="text-text-muted">· {ROLE_LABELS[m.role]}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {chat.hasMore && <button onClick={chat.loadMore} className="mx-auto block rounded-sm border border-border-strong px-3 py-1 text-[11px] text-text-secondary hover:bg-surface-2">Load earlier messages</button>}
        {chat.messages.map((m, i) => {
          const mine = m.sender_id === chat.me.id;
          const sender = byId.get(m.sender_id);
          const prev = chat.messages[i - 1];
          const newGroup = !prev || prev.sender_id !== m.sender_id || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 5 * 60000;
          const quoted = m.reply_to_id ? msgById.get(m.reply_to_id) : null;
          return (
            <div key={m.id} className={cn("group flex flex-col", mine ? "items-end" : "items-start")}>
              {newGroup && (
                <p className="mb-0.5 mt-2 text-[10px] text-text-muted">
                  <span className="font-medium text-text-secondary">{mine ? "You" : sender?.display_name ?? "…"}</span>
                  {!mine && sender && <> · {ROLE_LABELS[sender.role]}</>} · {format(new Date(m.created_at), "h:mm a")}
                </p>
              )}
              <div className="flex max-w-[85%] items-center gap-1">
                {mine && <ReplyBtn onClick={() => setReplyTo(m)} />}
                <div className={cn("min-w-0 rounded-md px-3 py-1.5 text-xs", mine ? "bg-accent text-accent-foreground" : "bg-surface-2 text-text-primary")}>
                  {m.reply_to_id && (
                    <div className={cn("mb-1 border-l-2 pl-2 text-[10px] opacity-80", mine ? "border-accent-foreground/50" : "border-accent")}>
                      {quoted ? (quoted.message ?? `Attachment: ${quoted.attachment_name}`) : "Earlier message"}
                    </div>
                  )}
                  {m.message && <p className="whitespace-pre-wrap break-words">{m.message}</p>}
                  {m.attachment_path && <Attachment path={m.attachment_path} name={m.attachment_name ?? "file"} />}
                </div>
                {!mine && <ReplyBtn onClick={() => setReplyTo(m)} />}
              </div>
            </div>
          );
        })}
        {seen && <p className="text-right text-[10px] text-text-muted">Seen</p>}
        {!chat.messages.length && <p className="py-10 text-center text-xs text-text-muted">No messages yet. Say hello 👋</p>}
        <div ref={bottom} />
      </div>

      <div className="border-t border-border-subtle p-2">
        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-sm bg-surface-2 px-2.5 py-1.5 text-[11px] text-text-secondary">
            <span className="truncate">Replying to: {replyTo.message ?? replyTo.attachment_name}</span>
            <button onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X className="h-3 w-3" /></button>
          </div>
        )}
        {file && (
          <div className="mb-2 flex items-center justify-between rounded-sm bg-surface-2 px-2.5 py-1.5 text-[11px]">
            <span className="flex items-center gap-1.5 truncate"><Paperclip className="h-3 w-3" />{file.name}</span>
            <button onClick={() => setFile(null)} aria-label="Remove file"><X className="h-3 w-3" /></button>
          </div>
        )}
        {emojiOpen && (
          <div className="mb-2 grid grid-cols-8 gap-1 rounded-sm border border-border-strong bg-surface-2 p-2">
            {EMOJI.map((e) => <button key={e} onClick={() => setText((t) => t + e)} className="rounded-sm p-1 text-base hover:bg-surface-hover">{e}</button>)}
          </div>
        )}
        <div className="flex items-end gap-1.5">
          <button onClick={() => fileRef.current?.click()} aria-label="Attach file" className="rounded-sm p-2 text-text-secondary hover:bg-surface-2"><Paperclip className="h-4 w-4" /></button>
          <input ref={fileRef} type="file" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          <button onClick={() => setEmojiOpen((o) => !o)} aria-label="Emoji" className="rounded-sm p-2 text-text-secondary hover:bg-surface-2"><Smile className="h-4 w-4" /></button>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Type a message"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } }}
            className={cn(inputCls, "max-h-24 flex-1 resize-none")} />
          <button onClick={submit} disabled={sending || (!text.trim() && !file)} aria-label="Send" className="flex h-9 w-9 items-center justify-center rounded-sm bg-accent text-accent-foreground disabled:opacity-50"><Send className="h-4 w-4" /></button>
        </div>
      </div>
    </>
  );
}

function Person({ name, role, avatar, you, online }: { name: string; role: string; avatar: string | null; you?: boolean; online?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div className="relative"><Avatar name={name} src={avatar} size={28} />{online && <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full border border-surface bg-status-success" />}</div>
      <div className="min-w-0 leading-tight">
        <p className="truncate text-xs font-semibold">{name}{you && <span className="font-normal text-text-muted"> (you)</span>}</p>
        <p className="truncate text-[10px] text-text-muted">{role}</p>
      </div>
    </div>
  );
}

const ReplyBtn = ({ onClick }: { onClick: () => void }) => (
  <button onClick={onClick} aria-label="Reply" className="rounded-sm p-1 text-text-muted opacity-0 hover:text-accent group-hover:opacity-100"><Reply className="h-3 w-3" /></button>
);

function Attachment({ path, name }: { path: string; name: string }) {
  const chat = useChat();
  const [url, setUrl] = useState<string | null>(null);
  const isImage = /\.(png|jpe?g|gif|webp)$/i.test(name);
  useEffect(() => { if (isImage) chat.attachmentUrl(path).then(setUrl); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  async function download() { const u = url ?? (await chat.attachmentUrl(path)); if (u) window.open(u, "_blank"); }
  if (isImage && url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={name} loading="lazy" onClick={download} className="mt-1 max-h-48 cursor-pointer rounded-sm" />;
  }
  return <button onClick={download} className="mt-1 flex items-center gap-1.5 rounded-sm bg-black/10 px-2 py-1 text-[11px] underline"><Download className="h-3 w-3" />{name}</button>;
}

/** New direct chat, or (Admin/Heads) a group message with quick recipient shortcuts. */
function NewChat({ onClose }: { onClose: () => void }) {
  const chat = useChat();
  const [mode, setMode] = useState<"direct" | "group">("direct");
  const [q, setQ] = useState("");
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [depts, setDepts] = useState<Department[]>([]);
  const [busy, setBusy] = useState(false);
  const canGroup = isManager(chat.me.role);

  useEffect(() => { createClient().from("departments").select("*").then(({ data }) => setDepts((data as Department[]) ?? [])); }, []);
  const list = chat.directory.filter((d) => d.display_name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const addWhere = (label: string, fn: (d: DirEntry) => boolean) => {
    const ids = chat.directory.filter(fn).map((d) => d.id);
    setPicked((p) => new Set([...p, ...ids]));
    if (!title) setTitle(label);
  };
  const dept = (code: string) => depts.find((d) => d.code === code)?.id;

  return (
    <Modal title="New message" onClose={onClose} maxWidth="max-w-md">
      {canGroup && (
        <div className="mb-3 flex border-b border-border-subtle text-xs">
          {(["direct", "group"] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={cn("flex-1 py-2 capitalize", mode === m ? "border-b-2 border-accent text-accent" : "text-text-secondary")}>{m === "group" ? "Group message" : "Direct"}</button>
          ))}
        </div>
      )}
      {mode === "group" && (
        <div className="mb-3 space-y-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Group name (e.g. Vector Department)" className={inputCls} />
          <p className="text-[10px] font-semibold uppercase tracking-wide text-text-muted">To (quick select)</p>
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => addWhere("Entire company", () => true)}>Entire company</Chip>
            <Chip onClick={() => addWhere("All Vector Artists", (d) => d.role === "vector_artist")}>All Vector Artists</Chip>
            <Chip onClick={() => addWhere("All Digitizers", (d) => d.role === "digitizer")}>All Digitizers</Chip>
            <Chip onClick={() => addWhere("All Heads", (d) => d.role === "head_vector" || d.role === "head_digitizing")}>All Heads</Chip>
            <Chip onClick={() => addWhere("Vector Department", (d) => d.department_id === dept("VECTOR"))}>Vector Department</Chip>
            <Chip onClick={() => addWhere("Digitizing Department", (d) => d.department_id === dept("DIGITIZING"))}>Digitizing Department</Chip>
            {picked.size > 0 && <Chip onClick={() => setPicked(new Set())}>Clear ({picked.size})</Chip>}
          </div>
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className={cn(inputCls, "mb-2")} autoFocus />
      <div className="scrollbar-thin max-h-64 overflow-y-auto rounded-sm border border-border-subtle">
        {list.map((d) => (
          <button key={d.id} onClick={() => (mode === "direct" ? (chat.startDirect(d.id), onClose()) : toggle(d.id))}
            className={cn("flex w-full items-center justify-between px-3 py-2 text-left hover:bg-surface-2", picked.has(d.id) && "bg-accent-soft")}>
            <span className="flex items-center gap-2 text-xs"><Avatar name={d.display_name} src={d.avatar_url} size={26} /><span>{d.display_name}<span className="text-text-muted"> · {ROLE_LABELS[d.role]}</span></span></span>
            {mode === "group" && <input type="checkbox" readOnly checked={picked.has(d.id)} />}
          </button>
        ))}
        {!list.length && <p className="p-4 text-center text-xs text-text-muted">No people found.</p>}
      </div>
      {mode === "group" && (
        <Button variant="primary" className="mt-3 w-full" disabled={!picked.size} loading={busy}
          onClick={async () => { setBusy(true); await chat.createGroup(title, [...picked]); setBusy(false); onClose(); }}>
          Create group ({picked.size} people)
        </Button>
      )}
    </Modal>
  );
}
const Chip = ({ children, onClick }: { children: React.ReactNode; onClick: () => void }) => (
  <button onClick={onClick} className="rounded-sm border border-border-strong px-2 py-1 text-[11px] text-text-secondary hover:border-accent hover:text-accent">{children}</button>
);
