import Link from "next/link";
import { format } from "date-fns";
import { Bell, PackageOpen, PlusCircle } from "lucide-react";
import { getCurrentCustomer } from "@/lib/customer";
import { createServerSupabase } from "@/lib/supabase/server";
import { CustomerStatusBadge, SpeedTag } from "@/components/customer/CustomerStatusBadge";
import { MarkNotificationsRead } from "@/components/customer/MarkNotificationsRead";
import { EmptyState } from "@/components/ui/EmptyState";
import { SERVICE_LABELS } from "@/lib/customer-labels";
import { cn } from "@/lib/utils";
import type { CustomerNotification, CustomerOrder } from "@/lib/database.types";

export default async function PortalHome() {
  const customer = await getCurrentCustomer();
  const supabase = await createServerSupabase();
  const [orders, notes] = await Promise.all([
    supabase.from("customer_orders").select("id, order_no, order_name, service, speed, status, submitted_at").eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(100),
    supabase.from("customer_notifications").select("*").eq("customer_id", customer.id).order("created_at", { ascending: false }).limit(6),
  ]);
  const list = (orders.data as Pick<CustomerOrder, "id" | "order_no" | "order_name" | "service" | "speed" | "status" | "submitted_at">[]) ?? [];
  const updates = (notes.data as CustomerNotification[]) ?? [];
  const waiting = list.filter((o) => o.status === "preview_sent").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Welcome, {customer.full_name.split(" ")[0]}</h1>
          <p className="text-xs text-text-secondary">{list.length} order{list.length === 1 ? "" : "s"}{waiting ? ` · ${waiting} waiting for your review` : ""}</p>
        </div>
        <Link href="/portal/new" className="inline-flex items-center gap-2 rounded-sm bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover"><PlusCircle className="h-4 w-4" /> New order</Link>
      </div>

      {updates.length > 0 && (
        <section className="rounded-md border border-border-subtle bg-surface p-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Bell className="h-4 w-4 text-accent" /> Updates</h2>
          <MarkNotificationsRead hasUnread={updates.some((u) => !u.read)} />
          <ul className="divide-y divide-border-subtle">
            {updates.map((u) => {
              const body = (
                <div className={cn("py-2 text-xs", !u.read && "font-medium")}>
                  <div className="flex items-center justify-between gap-3"><span className="text-text-primary">{u.title}{!u.read && <span className="ml-2 rounded-full bg-accent px-1.5 text-[9px] font-bold text-accent-foreground">NEW</span>}</span><span className="shrink-0 text-[10px] text-text-muted" suppressHydrationWarning>{format(new Date(u.created_at), "MMM d, h:mm a")}</span></div>
                  <p className="mt-0.5 font-normal text-text-secondary">{u.body}</p>
                </div>
              );
              return <li key={u.id}>{u.order_id ? <Link href={`/portal/orders/${u.order_id}`} className="block hover:bg-surface-2">{body}</Link> : body}</li>;
            })}
          </ul>
        </section>
      )}

      {!list.length ? (
        <EmptyState icon={PackageOpen} title="No orders yet" hint="Place your first order and it will appear here." />
      ) : (
        <div className="overflow-hidden rounded-md border border-border-subtle bg-surface">
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-wide text-text-muted">
                <tr><th className="px-4 py-2.5">Order ID</th><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Service</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5">Status</th><th className="px-4 py-2.5">Submitted</th></tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {list.map((o) => (
                  <tr key={o.id} className="hover:bg-surface-2">
                    <td className="px-4 py-3 font-mono font-semibold"><Link href={`/portal/orders/${o.id}`} className="text-accent hover:underline">{o.order_no}</Link></td>
                    <td className="max-w-56 truncate px-4 py-3">{o.order_name}</td>
                    <td className="px-4 py-3 text-text-secondary">{SERVICE_LABELS[o.service]}</td>
                    <td className="px-4 py-3"><SpeedTag speed={o.speed} /></td>
                    <td className="px-4 py-3"><CustomerStatusBadge status={o.status} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-text-muted" suppressHydrationWarning>{format(new Date(o.submitted_at), "MMM d, yyyy")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
