"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

export function ConfirmationModal({ open, title, description, confirmLabel = "Confirm", danger, loading, onConfirm, onClose }: {
  open: boolean; title: string; description: React.ReactNode; confirmLabel?: string; danger?: boolean;
  loading?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  if (!open) return null;
  return (
    <Modal title={title} onClose={onClose} maxWidth="max-w-sm">
      <div className="text-sm text-text-secondary">{description}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
