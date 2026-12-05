import { format } from "date-fns";
import { Download, Receipt } from "lucide-react";
import { getCurrentCustomer } from "@/lib/customer";
import { createServerSupabase } from "@/lib/supabase/server";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatMoney } from "@/lib/customer-labels";
import type { CustomerInvoice } from "@/lib/database.types";

export default async function InvoicesPage() {
  const customer = await getCurrentCustomer();
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("customer_invoices").select("*, order:customer_orders(order_no, order_name)")
    .eq("customer_id", customer.id).not("issued_at", "is", null).order("issued_at", { ascending: false }).limit(100);
  const invoices = (data as CustomerInvoice[]) ?? [];

  return (
    <div className="space-y-5">
      <div><h1 className="text-lg font-semibold">Invoices</h1><p className="text-xs text-text-secondary">An invoice is issued automatically when an order is completed.</p></div>
      {!invoices.length ? <EmptyState icon={Receipt} title="No invoices yet" hint="Completed orders appear here." /> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {invoices.map((inv) => (
            <article key={inv.id} className="overflow-hidden rounded-md border border-border-subtle bg-surface">
              <a href={`/api/customer/invoices/${inv.id}/image`} target="_blank" rel="noopener noreferrer" className="block bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/customer/invoices/${inv.id}/image`} alt={`Invoice ${inv.invoice_no}`} className="h-72 w-full object-contain object-top" loading="lazy" />
              </a>
              <div className="flex items-center justify-between gap-3 border-t border-border-subtle p-3 text-xs">
                <div className="min-w-0"><p className="font-mono font-semibold">{inv.invoice_no}</p><p className="truncate text-text-secondary">{inv.order?.order_no} · {inv.order?.order_name}</p><p className="text-text-muted" suppressHydrationWarning>{inv.issued_at && format(new Date(inv.issued_at), "MMM d, yyyy")} · {formatMoney(inv.amount, inv.currency)}</p></div>
                <a href={`/api/customer/invoices/${inv.id}/image?download=1`} className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border-strong px-2.5 py-1.5 hover:bg-surface-2"><Download className="h-3.5 w-3.5" /> Download</a>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
