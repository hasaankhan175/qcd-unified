"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { EmployeeFormModal } from "@/components/employees/EmployeeFormModal";
import type { Profile, UserStatus } from "@/lib/database.types";

const pw = () => { const c = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"; return Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => c[b % c.length]).join("") + "!7"; };

export function EmployeeProfileActions({ employee, isSelf }: { employee: Profile; isSelf: boolean }) {
  const router = useRouter(); const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState<UserStatus | null>(null);
  const [result, setResult] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function post(url: string, body: object) {
    setBusy(true);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { toast.error(json.error ?? "Something went wrong."); return null; }
    return json;
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => setEdit(true)}>Edit</Button>
      <Button onClick={() => setConfirmReset(true)}>Reset password</Button>
      {!isSelf && (employee.status === "active"
        ? <Button variant="danger" onClick={() => setConfirmStatus("inactive")}>Disable</Button>
        : <Button variant="primary" onClick={() => setConfirmStatus("active")}>Reactivate</Button>)}
      {edit && <EmployeeFormModal employee={employee} onClose={() => setEdit(false)} />}
      <ConfirmationModal open={confirmReset} title="Reset password?" confirmLabel="Reset password" loading={busy}
        description={`A new temporary password will be created for ${employee.display_name}. They must change it at next login.`}
        onClose={() => setConfirmReset(false)}
        onConfirm={async () => { const r = await post("/api/employees/reset-password", { profileId: employee.id, newPassword: pw() }); setConfirmReset(false); if (r) setResult(r); }} />
      <ConfirmationModal open={!!confirmStatus} danger={confirmStatus !== "active"} loading={busy}
        title={confirmStatus === "active" ? "Reactivate employee?" : "Disable employee?"} confirmLabel={confirmStatus === "active" ? "Reactivate" : "Disable"}
        description={`${employee.display_name} will ${confirmStatus === "active" ? "regain" : "lose"} access immediately. Work history is kept.`}
        onClose={() => setConfirmStatus(null)}
        onConfirm={async () => { const r = await post("/api/employees/set-status", { profileId: employee.id, status: confirmStatus }); setConfirmStatus(null); if (r) { toast.success("Status updated."); router.refresh(); } }} />
      {result && (
        <Modal title="Password reset" onClose={() => setResult(null)} maxWidth="max-w-sm">
          <div className="space-y-3">
            <div className="space-y-1.5 rounded-sm bg-surface-2 p-3 font-mono text-xs">
              <p><span className="text-text-muted">Username: </span>{result.username}</p>
              <p><span className="text-text-muted">New password: </span>{result.temporaryPassword}</p>
            </div>
            <Button className="w-full" onClick={() => { navigator.clipboard.writeText(`Username: ${result.username}\nPassword: ${result.temporaryPassword}`); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy credentials
            </Button>
            <Button variant="primary" className="w-full" onClick={() => setResult(null)}>Done</Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
