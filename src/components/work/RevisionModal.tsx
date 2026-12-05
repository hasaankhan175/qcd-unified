"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import type { RevisionReason } from "@/lib/database.types";
import { REASON_LABELS } from "@/lib/labels";
import { inputCls } from "@/lib/ui";

export function RevisionModal({ orderNumber, onClose, onSubmit }: {
  orderNumber: string; onClose: () => void; onSubmit: (reason: RevisionReason, comment: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState<RevisionReason>("other");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    if (!comment.trim()) return setError("A revision comment is required.");
    setBusy(true);
    const err = await onSubmit(reason, comment);
    setBusy(false);
    err ? setError(err) : onClose();
  }
  return (
    <Modal title={`Request revision — Order ${orderNumber}`} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">Reason (optional)</label>
          <select value={reason} onChange={(e) => setReason(e.target.value as RevisionReason)} className={inputCls}>
            {Object.entries(REASON_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-text-secondary">Revision comment *</label>
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={4} autoFocus className={inputCls}
            placeholder="e.g. Please clean the edges around the letter A and make the outline smoother." />
        </div>
        {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={go}>Send revision</Button>
        </div>
      </div>
    </Modal>
  );
}
