"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { Download, ExternalLink, FileIcon, MessageSquare, Pencil, Receipt, Send, UserPlus, XCircle, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { AssignToEmployeeModal } from "@/components/work/AssignToEmployeeModal";
import { StatusBadge } from "@/components/work/StatusBadge";
import { CustomerStatusBadge, SpeedTag } from "@/components/customer/CustomerStatusBadge";
import { SERVICE_LABELS, SPEC_LABELS, formatMoney } from "@/lib/customer-labels";
import { isAdmin, isCustomerStaff, isHead } from "@/lib/permissions";
import { friendlyError } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { CustomerInvoice, CustomerOrder, CustomerOrderFile, OrderSpeed, UserRole, WorkStatus } from "@/lib/database.types";

type FileRow = CustomerOrderFile & { url: string | null };

export function OrderDetailClient({ order, departmentId, role, files, work, preview, invoice }: {
  order: CustomerOrder; departmentId: string; role: UserRole; files: FileRow[];
  work: { id: string; status: WorkStatus; assigneeName: string | null; deleted: boolean } | null;
  preview: { before: string | null; after: string | null } | null; invoice: CustomerInvoice | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<null | "assign" | "edit" | "cancel" | "reopen">(null);
  const [price, setPrice] = useState(order.price == null ? "" : String(order.price));
  const [currency, setCurrency] = useState(order.currency);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const admin = isAdmin(role), head = isHead(role), sales = isCustomerStaff(role);
  const manager = admin || head;                       // the department filter is enforced by the database
  const open = !["completed", "cancelled"].includes(order.status);
  const canAssign = manager && order.status === "submitted" && !order.work_id;
  const canSend = manager && !!work && work.status === "success" && !!preview?.after && ["submitted", "preview_sent"].includes(order.status);
  const specs = Object.entries(order.specs ?? {}).filter(([, v]) => String(v).trim());

  async function run(fn: () => PromiseLike<{ error: any }>, ok: string) {
    setBusy(true); setErr(null);
    const { error } = await fn();
    setBusy(false);
    if (error) { setErr(friendlyError(error)); toast.error(friendlyError(error)); return false; }
    toast.success(ok); setModal(null); setNote(""); router.refresh(); return true;
  }
  async function assign(assigneeId: string) {
    const res = await fetch("/api/orders/assign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: order.id, assigneeId }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return (body.error as string) ?? "Could not assign the order.";
    toast.success(body.failed ? `Assigned. ${body.failed} file(s) could not be copied.` : "Order assigned to production.");
    router.refresh(); return null;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/orders" className="text-xs text-text-muted hover:text-text-primary">← Customer orders</Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold">{order.order_no}</h1>
            <CustomerStatusBadge status={order.status} /><SpeedTag speed={order.speed} />
          </div>
          <p className="mt-1 text-xs text-text-secondary">{order.order_name} · {SERVICE_LABELS[order.service]}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canAssign && <Button variant="primary" onClick={() => setModal("assign")}><UserPlus className="h-4 w-4" /> Assign to production</Button>}
          {canSend && <Button variant="primary" loading={busy} onClick={() => run(() => supabase.rpc("send_preview_to_customer", { p_work_id: work!.id }), "Preview sent to the customer.")}><Send className="h-4 w-4" /> Send preview to customer</Button>}
          {sales && open && <Button onClick={() => setModal("edit")}><Pencil className="h-4 w-4" /> Edit order</Button>}
          {sales && <Link href={`/customer-chat?c=${order.customer_id}&order=${order.id}`} className="inline-flex items-center gap-2 rounded-sm border border-border-strong bg-surface-2 px-4 py-2 text-sm font-medium hover:bg-surface-hover"><MessageSquare className="h-4 w-4" /> Chat with customer</Link>}
          {sales && open && <Button variant="danger" onClick={() => setModal("cancel")}><XCircle className="h-4 w-4" /> Cancel</Button>}
        </div>
      </div>

      {order.status === "changes_requested" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-status-high/40 bg-status-high/10 p-4 text-xs">
          <div><p className="font-semibold text-status-high">The customer requested changes</p><p className="mt-0.5 text-text-secondary">Read their message in Customer Chat, then send the work back to the artist.</p></div>
          {manager && work && <Button variant="primary" onClick={() => setModal("reopen")}><Undo2 className="h-4 w-4" /> Send back to artist</Button>}
        </div>
      )}
      {manager && work && order.status === "submitted" && work.status === "success" && !preview?.after && (
        <p className="rounded-md border border-border-subtle bg-surface p-3 text-xs text-text-secondary">Work is approved, but no preview image has been chosen yet. Open the work and choose the before/after preview, then come back to send it.</p>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="Customer request">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3">
              <Info k="Customer" v={order.customer?.full_name ?? "—"} /><Info k="Company" v={order.customer?.company ?? "—"} />
              <Info k="Email" v={order.customer?.email ?? "—"} /><Info k="Phone" v={order.customer?.phone ?? "—"} />
              <Info k="Order type" v={order.speed === "rush" ? "RUSH" : "Regular"} />
              <Info k="Submitted" v={format(new Date(order.submitted_at), "MMM d, h:mm a")} />
              {specs.map(([k, v]) => <Info key={k} k={SPEC_LABELS[k] ?? k} v={String(v)} />)}
            </dl>
            {order.instructions && <p className="mt-3 whitespace-pre-wrap rounded-sm bg-surface-2 p-2.5 text-xs text-text-secondary">{order.instructions}</p>}
          </Section>

          <Section title={`Customer files (${files.length})`}>
            {!files.length ? <p className="text-xs text-text-muted">No files.</p> : (
              <div className="space-y-1">{files.map((f) => (
                <a key={f.id} href={f.url ?? "#"} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 rounded-sm bg-surface-2 px-3 py-2 text-xs hover:bg-surface-hover">
                  <span className="flex min-w-0 items-center gap-2"><FileIcon className="h-3.5 w-3.5 shrink-0 text-text-muted" /><span className="truncate">{f.file_name}</span></span>
                  <span className="flex shrink-0 items-center gap-3 text-[10px] text-text-muted">{f.file_size ? `${(f.file_size / 1048576).toFixed(1)} MB` : ""}<Download className="h-3.5 w-3.5 text-accent" /></span>
                </a>))}</div>
            )}
          </Section>

          {preview?.after && (
            <Section title="Preview chosen for the customer">
              <div className={`grid gap-3 ${preview.before ? "sm:grid-cols-2" : ""}`}>
                {preview.before && <Fig label="Before" src={preview.before} />}<Fig label={preview.before ? "After" : "Preview"} src={preview.after} />
              </div>
            </Section>
          )}
        </div>

        <div className="space-y-5">
          <Section title="Production">
            {!order.work_id ? <p className="text-xs text-text-secondary">{order.status === "submitted" ? "Waiting for Admin or the Head to assign it." : "Not in production."}</p> : (
              <div className="space-y-2 text-xs">
                {work ? <><div className="flex items-center justify-between"><span className="text-text-muted">Status</span><StatusBadge status={work.status} /></div>
                  <div className="flex items-center justify-between"><span className="text-text-muted">With</span><span className="font-medium">{work.assigneeName ?? "—"}</span></div>
                  <Link href={`/work/${work.id}`} className="mt-1 inline-flex items-center gap-1.5 text-accent hover:underline"><ExternalLink className="h-3.5 w-3.5" /> Open work order</Link></>
                  : <p className="text-text-secondary">Assigned to production.</p>}
              </div>
            )}
          </Section>

          {sales && (
            <Section title="Price & invoice">
              <div className="space-y-2.5 text-xs">
                <div className="flex gap-2">
                  <input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="0.00" className={inputCls} aria-label="Price" />
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${inputCls} w-24`} aria-label="Currency"><option>USD</option><option>GBP</option><option>EUR</option><option>CAD</option><option>AUD</option><option>PKR</option></select>
                </div>
                <Button size="sm" loading={busy} disabled={price === "" || order.status === "cancelled"} onClick={() => run(() => supabase.rpc("set_customer_order_price", { p_order: order.id, p_amount: Number(price), p_currency: currency }), "Price saved.")}>Save price</Button>
                {invoice ? (
                  <div className="rounded-sm bg-surface-2 p-2.5">
                    <p className="flex items-center gap-1.5 font-medium"><Receipt className="h-3.5 w-3.5 text-accent" /> {invoice.invoice_no} · {formatMoney(invoice.amount, invoice.currency)}</p>
                    <p className="mt-0.5 text-text-muted">{invoice.issued_at ? `Issued ${format(new Date(invoice.issued_at), "MMM d, h:mm a")}` : "Waiting for a price. It is issued the moment you save one."}</p>
                    {invoice.issued_at && <a href={`/api/customer/invoices/${invoice.id}/image`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-accent hover:underline">View invoice image</a>}
                  </div>
                ) : <p className="text-text-muted">The invoice is created automatically when the customer approves the preview.</p>}
              </div>
            </Section>
          )}
        </div>
      </div>

      {modal === "assign" && (
        <AssignToEmployeeModal departmentId={departmentId} onlyEmployees={false} title={`Assign ${order.order_no}`} onClose={() => setModal(null)} onConfirm={(id) => assign(id)} />
      )}
      {modal === "edit" && <EditModal order={order} busy={busy} error={err} onClose={() => setModal(null)}
        onSave={(v) => run(() => supabase.rpc("edit_customer_order", { p_order: order.id, p_name: v.name, p_speed: v.speed, p_instructions: v.instructions, p_specs: v.specs }), "Order updated.")} />}
      {modal === "cancel" && (
        <Modal title={`Cancel ${order.order_no}?`} onClose={() => setModal(null)} maxWidth="max-w-md">
          <div className="space-y-3"><p className="text-xs text-text-secondary">The customer is told it was cancelled. Any production work is cancelled too.</p>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional, shown to the customer)" className={inputCls} />
            {err && <p className="text-xs text-status-critical">{err}</p>}
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setModal(null)}>Keep order</Button>
              <Button variant="danger" loading={busy} onClick={() => run(() => supabase.rpc("cancel_customer_order", { p_order: order.id, p_reason: note || null }), "Order cancelled.")}>Cancel order</Button></div></div>
        </Modal>
      )}
      {modal === "reopen" && work && (
        <Modal title="Send back to the artist" onClose={() => setModal(null)} maxWidth="max-w-md">
          <div className="space-y-3"><p className="text-xs text-text-secondary">The work returns to the artist as a revision. The customer keeps seeing “Submitted”.</p>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="What should the artist change?" className={inputCls} />
            {err && <p className="text-xs text-status-critical">{err}</p>}
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setModal(null)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={() => run(() => supabase.rpc("reopen_work_for_customer_revision", { p_work_id: work.id, p_comment: note }), "Sent back to the artist.")}>Send back</Button></div></div>
        </Modal>
      )}
    </div>
  );
}

function EditModal({ order, busy, error, onClose, onSave }: {
  order: CustomerOrder; busy: boolean; error: string | null; onClose: () => void;
  onSave: (v: { name: string; speed: OrderSpeed; instructions: string; specs: Record<string, string> }) => void;
}) {
  const [name, setName] = useState(order.order_name);
  const [speed, setSpeed] = useState<OrderSpeed>(order.speed);
  const [instructions, setInstructions] = useState(order.instructions ?? "");
  const [specs, setSpecs] = useState<Record<string, string>>({ ...(order.specs ?? {}) });
  const keys = order.service === "embroidery" ? ["size", "colors", "placement", "fabric", "formats"] : ["size", "colors", "formats"];
  return (
    <Modal title={`Edit ${order.order_no} for the customer`} onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-3 text-xs">
        <p className="text-text-secondary">Use this when the customer contacts Sales with their Order ID and asks for a change.</p>
        <label className="block"><span className="mb-1 block font-medium text-text-secondary">Order name</span><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></label>
        <label className="block"><span className="mb-1 block font-medium text-text-secondary">Order type</span>
          <select value={speed} onChange={(e) => setSpeed(e.target.value as OrderSpeed)} className={inputCls}><option value="regular">Regular</option><option value="rush">Rush</option></select></label>
        <div className="grid grid-cols-2 gap-3">{keys.map((k) => (
          <label key={k} className="block"><span className="mb-1 block font-medium text-text-secondary">{SPEC_LABELS[k]}</span><input value={specs[k] ?? ""} onChange={(e) => setSpecs((p) => ({ ...p, [k]: e.target.value }))} className={inputCls} /></label>))}</div>
        <label className="block"><span className="mb-1 block font-medium text-text-secondary">Instructions</span><textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={4} className={inputCls} /></label>
        {error && <p className="text-status-critical" role="alert">{error}</p>}
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={() => onSave({ name, speed, instructions, specs: Object.fromEntries(Object.entries(specs).filter(([, v]) => v.trim())) })}>Save changes</Button></div>
      </div>
    </Modal>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-md border border-border-subtle bg-surface p-4"><h2 className="mb-3 text-sm font-semibold">{title}</h2>{children}</div>
);
const Info = ({ k, v }: { k: string; v: string }) => (<div><dt className="text-[10px] uppercase tracking-wide text-text-muted">{k}</dt><dd className="break-words font-medium">{v}</dd></div>);
const Fig = ({ label, src }: { label: string; src: string }) => (
  <figure><figcaption className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{label}</figcaption>
    <a href={src} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-sm border border-border-subtle bg-white">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={src} alt={label} className="max-h-72 w-full object-contain" /></a></figure>
);
