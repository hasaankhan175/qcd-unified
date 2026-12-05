"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { WorkloadPicker } from "@/components/work/WorkloadPicker";
import { inputCls } from "@/lib/ui";

/** Used both for the Head's "ASSIGN TO EMPLOYEE" decision and for Admin/Head reassignment. */
export function AssignToEmployeeModal({ departmentId, onlyEmployees, excludeId, title, onClose, onConfirm }: {
  departmentId: string; onlyEmployees: boolean; excludeId?: string | null; title: string; onClose: () => void;
  onConfirm: (assigneeId: string, reason: string) => Promise<string | null>;
}) {
  const [pick, setPick] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    if (!pick) return setError("Choose a person first.");
    setBusy(true);
    const err = await onConfirm(pick, reason);
    setBusy(false);
    err ? setError(err) : onClose();
  }
  return (
    <Modal title={title} onClose={onClose} maxWidth="max-w-xl">
      <div className="space-y-3">
        <WorkloadPicker departmentId={departmentId} onlyEmployees={onlyEmployees} excludeId={excludeId} value={pick} onChange={setPick} />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" className={inputCls} />
        {error && <p className="text-xs text-status-critical" role="alert">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} onClick={go}>Assign</Button>
        </div>
      </div>
    </Modal>
  );
}
