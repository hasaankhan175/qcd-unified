import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import { ShoppingBag } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { isAdmin, isHead, isSales } from "@/lib/permissions";
import { CustomerStatusBadge, SpeedTag } from "@/components/customer/CustomerStatusBadge";
import { StatusBadge } from "@/components/work/StatusBadge";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { SERVICE_LABELS, formatMoney } from "@/lib/customer-labels";
import { PAGE_SIZE } from "@/lib/config";
import { cleanSearch, cn } from "@/lib/utils";
import type { CustomerOrder, WorkStatus } from "@/lib/database.types";

type SP = Record<string, string | undefined>;
const VIEWS: { key: string; label: string }[] = [
  { key: "all", label: "All" }, { key: "new", label: "Needs assigning" }, { key: "preview", label: "Preview sent" },
  { key: "changes", label: "Changes requested" }, { key: "completed", label: "Completed" }, { key: "cancelled", label: "Cancelled" },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!(isAdmin(me.role) || isHead(me.role) || isSales(me.role))) redirect("/dashboard");   // artists / digitizers never see customer orders
  const supabase = await createServerSupabase();
  const view = VIEWS.some((v) => v.key === sp.view) ? sp.view! : "all";
  const page = Math.max(1, Number(sp.page) || 1);

  const base = () => supabase.from("customer_orders");
  let q = supabase.from("customer_orders").select("*, customer:customers(full_name, company)", { count: "exact" });
  if (view === "new") q = q.eq("status", "submitted").is("work_id", null);
  if (view === "preview") q = q.eq("status", "preview_sent");
  if (view === "changes") q = q.eq("status", "changes_requested");
  if (view === "completed") q = q.eq("status", "completed");
  if (view === "cancelled") q = q.eq("status", "cancelled");
  if (sp.service === "vector" || sp.service === "embroidery") q = q.eq("service", sp.service);
  if (sp.speed === "rush" || sp.speed === "regular") q = q.eq("speed", sp.speed);
  const term = cleanSearch(sp.q ?? "");
  if (term) q = q.or(`order_no.ilike.%${term}%,order_name.ilike.%${term}%`);

  const [{ data, count }, newCount, changesCount] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    base().select("id", { count: "exact", head: true }).eq("status", "submitted").is("work_id", null),
    base().select("id", { count: "exact", head: true }).eq("status", "changes_requested"),
  ]);
  const rows = (data as CustomerOrder[]) ?? [];
  const total = count ?? rows.length;

  // production status (Admin / the department Head can see it; Sales cannot, by design)
  const workIds = rows.map((r) => r.work_id).filter(Boolean) as string[];
  const { data: works } = workIds.length ? await supabase.from("work_orders").select("id, status").in("id", workIds) : { data: [] as { id: string; status: WorkStatus }[] };
  const workStatus = new Map((works ?? []).map((w) => [w.id, w.status as WorkStatus]));
  const badge: Record<string, number> = { new: newCount.count ?? 0, changes: changesCount.count ?? 0 };
  const href = (v: string) => `/orders?${new URLSearchParams({ view: v, ...(sp.q ? { q: sp.q } : {}) }).toString()}`;

  return (
    <div className="space-y-4">
      <LiveRefresh channel="customer-orders" sources={[{ table: "customer_orders" }]} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-lg font-semibold">Customer Orders</h1><p className="text-xs text-text-secondary">{total.toLocaleString()} order{total === 1 ? "" : "s"}</p></div>
        <form className="flex gap-2" action="/orders">
          <input type="hidden" name="view" value={view} />
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Search Order ID or name…" className="w-56 rounded-sm border border-border-strong bg-surface-2 px-3 py-2 text-xs outline-none focus:border-accent" />
          <select name="service" defaultValue={sp.service ?? ""} className="rounded-sm border border-border-strong bg-surface-2 px-2 py-2 text-xs"><option value="">All services</option><option value="vector">Vector</option><option value="embroidery">Embroidery</option></select>
          <select name="speed" defaultValue={sp.speed ?? ""} className="rounded-sm border border-border-strong bg-surface-2 px-2 py-2 text-xs"><option value="">Regular + Rush</option><option value="rush">Rush only</option><option value="regular">Regular only</option></select>
          <button className="rounded-sm bg-accent px-3 py-2 text-xs font-medium text-accent-foreground hover:bg-accent-hover">Filter</button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {VIEWS.map((v) => (
          <Link key={v.key} href={href(v.key)} className={cn("flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-xs", view === v.key ? "border-accent bg-accent-soft font-medium text-accent" : "border-border-strong text-text-secondary hover:bg-surface-2")}>
            {v.label}{badge[v.key] ? <span className="rounded-full bg-accent px-1.5 text-[10px] font-bold text-accent-foreground">{badge[v.key]}</span> : null}
          </Link>
        ))}
      </div>

      {!rows.length ? <EmptyState icon={ShoppingBag} title="No orders found" hint="New customer orders appear here the moment they are submitted." /> : (
        <div className="overflow-hidden rounded-md border border-border-subtle bg-surface">
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-surface-2 text-left text-[10px] uppercase tracking-wide text-text-muted">
                <tr><th className="px-3 py-2.5">Order ID</th><th className="px-3 py-2.5">Name</th><th className="px-3 py-2.5">Customer</th><th className="px-3 py-2.5">Service</th><th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Customer sees</th><th className="px-3 py-2.5">Production</th><th className="px-3 py-2.5">Price</th><th className="px-3 py-2.5">Submitted</th></tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {rows.map((o) => {
                  const ws = o.work_id ? workStatus.get(o.work_id) : null;
                  return (
                    <tr key={o.id} className="hover:bg-surface-2">
                      <td className="px-3 py-3 font-mono font-semibold"><Link href={`/orders/${o.id}`} className="text-accent hover:underline">{o.order_no}</Link></td>
                      <td className="max-w-48 truncate px-3 py-3">{o.order_name}</td>
                      <td className="max-w-40 truncate px-3 py-3 text-text-secondary">{o.customer?.full_name}{o.customer?.company ? ` · ${o.customer.company}` : ""}</td>
                      <td className="px-3 py-3 text-text-secondary">{SERVICE_LABELS[o.service]}</td>
                      <td className="px-3 py-3"><SpeedTag speed={o.speed} /></td>
                      <td className="px-3 py-3"><CustomerStatusBadge status={o.status} /></td>
                      <td className="px-3 py-3">{ws ? <StatusBadge status={ws} /> : o.work_id ? <span className="text-text-muted">In production</span> : o.status === "submitted" ? <span className="font-medium text-accent">Needs assigning</span> : <span className="text-text-muted">—</span>}</td>
                      <td className="px-3 py-3 font-mono text-text-secondary">{formatMoney(o.price, o.currency)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-text-muted" suppressHydrationWarning>{format(new Date(o.submitted_at), "MMM d, h:mm a")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Pagination total={total} page={page} />
    </div>
  );
}
