"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, MessageSquareWarning } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { friendlyError } from "@/lib/utils";
import { inputCls } from "@/lib/ui";
import type { CustomerOrderStatus } from "@/lib/database.types";

/** Before / after preview with the customer's Approve or Request-changes decision. */
export function PreviewReview({ orderId, orderNo, status, before, after }: {
  orderId: string; orderNo: string; status: CustomerOrderStatus; before: string | null; after: string | null;
}) {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter(); const toast = useToast();
  const [approveOpen, setApproveOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = status === "preview_sent";

  async function approve() {
    setBusy(true);
    const { error: err } = await supabase.rpc("customer_approve_order", { p_order: orderId });
    setBusy(false);
    if (err) { setApproveOpen(false); return toast.error(friendlyError(err)); }
    setApproveOpen(false); toast.success("Approved. Your files are ready to download."); router.refresh();
  }
  async function requestChanges() {
    setBusy(true); setError(null);
    const { error: err } = await supabase.rpc("customer_request_changes", { p_order: orderId, p_comment: comment });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setChangesOpen(false); setComment(""); toast.success("Sent to our team."); router.refresh();
  }

  return (
    <section className="rounded-md border border-border-subtle bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold">{waiting ? "Please review your preview" : "Preview"}</h2>
      <div className={`grid gap-3 ${before ? "sm:grid-cols-2" : ""}`}>
        {before && <Figure label="Before" src={before} />}
        {after && <Figure label={before ? "After" : "Preview"} src={after} />}
      </div>
      <p className="mt-2 text-[11px] text-text-muted">This preview is watermarked. Your final files are delivered as soon as you approve.</p>

      {waiting && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => setApproveOpen(true)}><CheckCircle2 className="h-4 w-4" /> Approve</Button>
          <Button onClick={() => setChangesOpen(true)}><MessageSquareWarning className="h-4 w-4" /> Request changes</Button>
        </div>
      )}
      {status === "changes_requested" && (
        <p className="mt-4 rounded-sm bg-surface-2 p-3 text-xs text-text-secondary">We received your change request for {orderNo}. Our team is reviewing it and will update you here.</p>
      )}

      <ConfirmationModal open={approveOpen} title="Approve this preview?" confirmLabel="Yes, approve" loading={busy}
        description={<>Approving completes order <b>{orderNo}</b>. Your final files will be released immediately and your invoice will be issued.</>}
        onClose={() => setApproveOpen(false)} onConfirm={approve} />
      {changesOpen && (
        <Modal title="Request changes" onClose={() => !busy && setChangesOpen(false)} maxWidth="max-w-md">
          <div className="space-y-3">
            <p className="text-xs text-text-secondary">Tell us what to change. Be as specific as you can.</p>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={5} maxLength={1500} className={inputCls} autoFocus />
            {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setChangesOpen(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={requestChanges}>Send request</Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function Figure({ label, src }: { label: string; src: string }) {
  return (
    <figure>
      <figcaption className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{label}</figcaption>
      <a href={src} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-sm border border-border-subtle bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={label} className="max-h-96 w-full object-contain" />
      </a>
    </figure>
  );
}
