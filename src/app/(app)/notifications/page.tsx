"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCheck, Bell } from "lucide-react";
import { formatDistanceToNowStrict } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import type { NotificationRow } from "@/lib/database.types";
import { notificationHref } from "@/components/notifications/NotificationCenter";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/utils";

const SIZE = 30;

export default function NotificationsPage() {
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (offset: number) => {
    const { data } = await supabase.from("notifications").select("*").order("created_at", { ascending: false }).range(offset, offset + SIZE - 1);
    const rows = (data as NotificationRow[]) ?? [];
    setItems((p) => (offset ? [...p, ...rows] : rows)); setMore(rows.length === SIZE); setLoading(false);
  }, [supabase]);
  useEffect(() => { load(0); }, [load]);

  async function markAll() {
    setItems((p) => p.map((i) => ({ ...i, read: true })));
    await supabase.from("notifications").update({ read: true }).eq("read", false);
  }
  async function markOne(n: NotificationRow) {
    if (n.read) return;
    setItems((p) => p.map((i) => (i.id === n.id ? { ...i, read: true } : i)));
    await supabase.from("notifications").update({ read: true }).eq("id", n.id);
  }
  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold">Notifications</h1>
        <button onClick={markAll} className="flex items-center gap-1.5 text-xs text-text-secondary hover:text-accent"><CheckCheck className="h-3.5 w-3.5" /> Mark all as read</button>
      </div>
      {!loading && !items.length ? <EmptyState icon={Bell} title="No notifications." hint="New work, revisions and messages show up here." /> : (
        <div className="divide-y divide-border-subtle rounded-md border border-border-subtle bg-surface">
          {items.map((n) => (
            <Link key={n.id} href={notificationHref(n)} onClick={() => markOne(n)} className={cn("block px-4 py-3 hover:bg-surface-2", !n.read && "bg-accent-soft")}>
              <div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{n.title}</span><span className="text-[11px] text-text-muted" suppressHydrationWarning>{formatDistanceToNowStrict(new Date(n.created_at))} ago</span></div>
              <p className="mt-0.5 text-xs text-text-secondary">{n.message}</p>
            </Link>
          ))}
        </div>
      )}
      {more && <button onClick={() => load(items.length)} className="mx-auto block rounded-sm border border-border-strong px-4 py-2 text-xs hover:bg-surface-2">Load more</button>}
    </div>
  );
}
