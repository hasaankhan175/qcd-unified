"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import type { NotificationRow } from "@/lib/database.types";
import { playNotificationSound } from "@/lib/sound";
import { cn } from "@/lib/utils";

export const notificationHref = (n: Pick<NotificationRow, "work_id" | "type" | "title" | "message">) => {
  if (n.work_id) return `/work/${n.work_id}`;
  if (n.title === "Customer message") return "/customer-chat";
  const orderNo = /\bVO-\d+\b/.exec(`${n.title} ${n.message}`)?.[0];
  if (orderNo) return `/orders?q=${orderNo}`;
  return n.type === "message" || n.type === "group_message" ? "/messages" : "/notifications";
};

export function NotificationCenter({ profileId }: { profileId: string }) {
  const supabase = useMemo(() => createClient(), []);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("unsupported");

  const load = useCallback(async () => {
    const [list, count] = await Promise.all([
      supabase.from("notifications").select("*").eq("recipient_id", profileId).order("created_at", { ascending: false }).limit(20),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", profileId).eq("read", false),
    ]);
    setItems((list.data as NotificationRow[]) ?? []);
    setUnread(count.count ?? 0);
  }, [supabase, profileId]);

  useEffect(() => {
    if (typeof Notification !== "undefined") setPerm(Notification.permission);
    load();
    // Realtime: works in every open tab, no refresh needed
    const ch = supabase.channel(`notif:${profileId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${profileId}` }, (p) => {
        const n = p.new as NotificationRow;
        setItems((prev) => [n, ...prev].slice(0, 20));
        setUnread((c) => c + 1);
        playNotificationSound(n.type);
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
          const note = new Notification("Quality Care Digitizing", { body: `${n.title}\n${n.message}`, tag: n.id });
          note.onclick = () => { window.focus(); window.location.href = notificationHref(n); };
        }
      }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [supabase, profileId, load]);

  async function markAllRead() {
    setItems((p) => p.map((i) => ({ ...i, read: true }))); setUnread(0);
    await supabase.from("notifications").update({ read: true }).eq("recipient_id", profileId).eq("read", false);
  }
  async function markRead(n: NotificationRow) {
    setOpen(false);
    if (n.read) return;
    setItems((p) => p.map((i) => (i.id === n.id ? { ...i, read: true } : i))); setUnread((c) => Math.max(0, c - 1));
    await supabase.from("notifications").update({ read: true }).eq("id", n.id);
  }
  async function enableDesktop() {
    if (typeof Notification === "undefined") return;
    setPerm(await Notification.requestPermission());
  }

  return (
    <div className="relative">
      <button onClick={() => { setOpen((o) => !o); if (!open) load(); }} aria-label="Notifications"
        className="relative flex h-9 w-9 items-center justify-center rounded-sm text-text-secondary hover:bg-surface-2 hover:text-text-primary">
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-1rem)] rounded-md border border-border-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
              <span className="text-sm font-semibold">Notifications</span>
              <button onClick={markAllRead} className="flex items-center gap-1 text-xs text-text-secondary hover:text-accent"><CheckCheck className="h-3.5 w-3.5" /> Mark all read</button>
            </div>
            {perm === "default" && (
              <button onClick={enableDesktop} className="w-full border-b border-border-subtle bg-accent-soft px-4 py-2 text-left text-[11px] text-accent">
                Turn on desktop alerts so you hear about new work even when this tab is in the background →
              </button>
            )}
            <div className="scrollbar-thin max-h-96 overflow-y-auto">
              {items.length === 0 && <p className="p-6 text-center text-xs text-text-muted">No notifications.</p>}
              {items.map((n) => (
                <Link key={n.id} href={notificationHref(n)} onClick={() => markRead(n)}
                  className={cn("block border-b border-border-subtle px-4 py-3 text-xs hover:bg-surface-2", !n.read && "bg-accent-soft")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-text-primary">{n.title}</span>
                    <span className="shrink-0 text-[10px] text-text-muted">{formatDistanceToNowStrict(new Date(n.created_at))}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-text-secondary">{n.message}</p>
                </Link>
              ))}
            </div>
            <Link href="/notifications" onClick={() => setOpen(false)} className="block px-4 py-2.5 text-center text-xs text-accent hover:underline">View all</Link>
          </div>
        </>
      )}
    </div>
  );
}
