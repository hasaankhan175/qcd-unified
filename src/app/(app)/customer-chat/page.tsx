import Link from "next/link";
import { redirect } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import { MessagesSquare } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { isCustomerStaff } from "@/lib/permissions";
import { ChatThread } from "@/components/customer/ChatThread";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn } from "@/lib/utils";
import type { CustomerMessage } from "@/lib/database.types";

interface Thread { customer_id: string; full_name: string; company: string | null; email: string; last_body: string | null; last_at: string | null; unread: number }

export default async function CustomerChatPage({ searchParams }: { searchParams: Promise<{ c?: string; order?: string }> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!isCustomerStaff(me.role)) redirect("/dashboard");
  const supabase = await createServerSupabase();

  const { data: raw } = await supabase.rpc("get_customer_threads");
  const threads = ((raw as Thread[]) ?? []).map((t) => ({ ...t, unread: Number(t.unread) }));
  const selected = threads.find((t) => t.customer_id === sp.c) ?? null;

  const [{ data: msgs }, ctx] = selected ? await Promise.all([
    supabase.from("customer_messages").select("*").eq("customer_id", selected.customer_id).order("created_at", { ascending: true }).limit(300),
    sp.order && /^[0-9a-f-]{36}$/i.test(sp.order)
      ? supabase.from("customer_orders").select("id, order_no").eq("id", sp.order).eq("customer_id", selected.customer_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]) : [{ data: [] }, { data: null }];

  return (
    <div className="space-y-4">
      <LiveRefresh channel="customer-chat" sources={[{ table: "customer_messages" }]} />
      <div><h1 className="text-lg font-semibold">Customer Chat</h1><p className="text-xs text-text-secondary">Message customers directly. They only see “Quality Care Team”.</p></div>
      <div className="grid gap-4 md:grid-cols-[280px_1fr]">
        <aside className="max-h-[70vh] overflow-y-auto rounded-md border border-border-subtle bg-surface scrollbar-thin">
          {!threads.length ? <p className="p-4 text-xs text-text-muted">No customers yet.</p> : threads.map((t) => (
            <Link key={t.customer_id} href={`/customer-chat?c=${t.customer_id}`}
              className={cn("block border-b border-border-subtle px-4 py-3 text-xs hover:bg-surface-2", selected?.customer_id === t.customer_id && "bg-accent-soft")}>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-medium text-text-primary">{t.full_name}</span>
                {t.unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">{t.unread}</span>}
              </div>
              {t.company && <p className="truncate text-[10px] text-text-muted">{t.company}</p>}
              <p className="mt-0.5 truncate text-text-secondary">{t.last_body ?? "No messages yet"}</p>
              {t.last_at && <p className="mt-0.5 text-[10px] text-text-muted" suppressHydrationWarning>{formatDistanceToNowStrict(new Date(t.last_at))} ago</p>}
            </Link>
          ))}
        </aside>
        {selected ? (
          <div className="space-y-2">
            <p className="text-xs text-text-secondary"><span className="font-medium text-text-primary">{selected.full_name}</span> · {selected.email}</p>
            <ChatThread viewer="staff" customerId={selected.customer_id} messages={(msgs as CustomerMessage[]) ?? []} contextOrder={ctx.data as { id: string; order_no: string } | null} />
          </div>
        ) : <EmptyState icon={MessagesSquare} title="Select a customer" hint="Pick a conversation on the left." />}
      </div>
    </div>
  );
}
