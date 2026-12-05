import Link from "next/link";
import { notFound } from "next/navigation";
import { format } from "date-fns";
import { Check, Download, FileIcon, MessageCircle, Receipt } from "lucide-react";
import { getCurrentCustomer } from "@/lib/customer";
import { createServerSupabase } from "@/lib/supabase/server";
import { getDeliverables, getPreviewUrls } from "@/lib/customer-files";
import { CustomerStatusBadge, SpeedTag } from "@/components/customer/CustomerStatusBadge";
import { PreviewReview } from "@/components/customer/PreviewReview";
import { SERVICE_LABELS, SPEC_LABELS, formatMoney } from "@/lib/customer-labels";
import { cn } from "@/lib/utils";
import type { CustomerInvoice, CustomerOrder, CustomerOrderFile } from "@/lib/database.types";

const STEPS = ["Submitted", "Preview ready", "Approved"];

export default async function CustomerOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const customer = await getCurrentCustomer();
  const supabase = await createServerSupabase();

  const { data } = await supabase.from("customer_orders").select("*").eq("id", id).eq("customer_id", customer.id).maybeSingle();
  if (!data) notFound();                                  // RLS + owner filter: other customers' orders do not exist for you
  const order = data as CustomerOrder;

  const [filesRes, invRes] = await Promise.all([
    supabase.from("customer_order_files").select("*").eq("order_id", id).order("created_at"),
    supabase.from("customer_invoices").select("*").eq("order_id", id).not("issued_at", "is", null).maybeSingle(),
  ]);
  const myFiles = (filesRes.data as CustomerOrderFile[]) ?? [];
  const { data: signed } = myFiles.length ? await supabase.storage.from("customer-uploads").createSignedUrls(myFiles.map((f) => f.storage_path), 3600) : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const showPreview = order.work_id && ["preview_sent", "changes_requested", "completed"].includes(order.status);
  const preview = showPreview ? await getPreviewUrls(order.work_id!) : null;
  const deliverables = order.status === "completed" && order.work_id ? await getDeliverables(order.work_id) : [];
  const invoice = invRes.data as CustomerInvoice | null;

  const stepIndex = order.status === "completed" ? 3 : order.status === "preview_sent" || order.status === "changes_requested" ? 2 : 1;
  const specs = Object.entries(order.specs ?? {}).filter(([, v]) => String(v).trim());

  return (
    <div className="space-y-5">
      <div>
        <Link href="/portal" className="text-xs text-text-muted hover:text-text-primary">← My orders</Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="font-mono text-xl font-semibold">{order.order_no}</h1>
          <CustomerStatusBadge status={order.status} /><SpeedTag speed={order.speed} />
        </div>
        <p className="mt-1 text-sm text-text-secondary">{order.order_name}</p>
      </div>

      {order.status !== "cancelled" && (
        <ol className="flex items-center gap-2 rounded-md border border-border-subtle bg-surface p-4 text-xs">
          {STEPS.map((s, i) => {
            const done = i < stepIndex, current = i === stepIndex - 1 && order.status !== "completed";
            return (
              <li key={s} className="flex flex-1 items-center gap-2">
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold", done ? "border-status-success bg-status-success text-white" : current ? "border-accent text-accent" : "border-border-strong text-text-muted")}>
                  {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className={cn(done || current ? "font-medium text-text-primary" : "text-text-muted")}>{s}</span>
                {i < STEPS.length - 1 && <span className="h-px flex-1 bg-border-strong" />}
              </li>
            );
          })}
        </ol>
      )}

      {order.status === "submitted" && (
        <p className="rounded-md border border-border-subtle bg-surface p-4 text-xs text-text-secondary">Your order is submitted and our team is working on it. We will notify you here as soon as your preview is ready.</p>
      )}

      {showPreview && preview?.after && (
        <PreviewReview orderId={order.id} orderNo={order.order_no} status={order.status} before={preview.before} after={preview.after} />
      )}

      {order.status === "completed" && (
        <section className="rounded-md border border-status-success/30 bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold">Your files</h2>
          {!deliverables.length ? <p className="text-xs text-text-muted">Your files will appear here shortly.</p> : (
            <div className="space-y-1.5">
              {deliverables.map((f) => (
                <a key={f.id} href={`/api/customer/files/${f.id}`} className="flex items-center justify-between gap-3 rounded-sm bg-surface-2 px-3 py-2 text-xs hover:bg-surface-hover">
                  <span className="flex min-w-0 items-center gap-2"><FileIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" /><span className="truncate">{f.file_name}</span></span>
                  <Download className="h-3.5 w-3.5 shrink-0 text-accent" />
                </a>
              ))}
            </div>
          )}
          {invoice ? (
            <Link href="/portal/invoices" className="mt-4 inline-flex items-center gap-2 text-xs text-accent hover:underline"><Receipt className="h-3.5 w-3.5" /> Invoice {invoice.invoice_no} · {formatMoney(invoice.amount, invoice.currency)}</Link>
          ) : (
            <p className="mt-4 text-[11px] text-text-muted">Your invoice will appear in the Invoices tab shortly.</p>
          )}
        </section>
      )}

      <section className="rounded-md border border-border-subtle bg-surface p-4">
        <h2 className="mb-3 text-sm font-semibold">Order details</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
          <Info k="Order ID" v={order.order_no} mono /><Info k="Order name" v={order.order_name} />
          <Info k="Service" v={SERVICE_LABELS[order.service]} /><Info k="Type" v={order.speed === "rush" ? "Rush" : "Regular"} />
          <Info k="Submitted" v={format(new Date(order.submitted_at), "MMM d, yyyy h:mm a")} />
          {specs.map(([k, v]) => <Info key={k} k={SPEC_LABELS[k] ?? k} v={String(v)} />)}
        </dl>
        {order.instructions && <p className="mt-3 whitespace-pre-wrap rounded-sm bg-surface-2 p-2.5 text-xs text-text-secondary">{order.instructions}</p>}
        {myFiles.length > 0 && (
          <div className="mt-4"><p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">Files you sent</p>
            <div className="space-y-1">{myFiles.map((f) => (
              <a key={f.id} href={urlByPath.get(f.storage_path) ?? "#"} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-sm bg-surface-2 px-3 py-1.5 text-xs hover:bg-surface-hover"><FileIcon className="h-3.5 w-3.5 text-text-muted" /><span className="truncate">{f.file_name}</span></a>
            ))}</div>
          </div>
        )}
      </section>

      {order.status !== "cancelled" && order.status !== "completed" && (
        <p className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          Need a change to this order? You can no longer edit it yourself —
          <Link href={`/portal/messages?order=${order.id}`} className="inline-flex items-center gap-1 text-accent hover:underline"><MessageCircle className="h-3.5 w-3.5" /> message our sales team</Link>
          and quote <span className="font-mono font-semibold text-text-primary">{order.order_no}</span>.
        </p>
      )}
    </div>
  );
}

const Info = ({ k, v, mono }: { k: string; v: string; mono?: boolean }) => (
  <div><dt className="text-[10px] uppercase tracking-wide text-text-muted">{k}</dt><dd className={cn("font-medium text-text-primary", mono && "font-mono")}>{v}</dd></div>
);
