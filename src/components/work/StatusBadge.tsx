import type { WorkStatus } from "@/lib/database.types";
import { cn } from "@/lib/utils";

const LABELS: Record<WorkStatus, string> = {
  assigned: "Assigned", accepted: "Accepted", in_progress: "In Progress", submitted: "Submitted", under_review: "Under Review",
  revision_requested: "Revision Requested", resubmitted: "Resubmitted", success: "Success", cancelled: "Cancelled",
  on_hold: "On Hold", archived: "Archived",
};
const STYLES: Record<WorkStatus, string> = {
  assigned: "bg-surface-2 text-text-secondary border-border-strong",
  accepted: "bg-status-normal/10 text-status-normal border-status-normal/30",
  in_progress: "bg-accent-soft text-accent border-accent/40",
  submitted: "bg-status-normal/10 text-status-normal border-status-normal/30",
  under_review: "bg-status-warning/10 text-status-warning border-status-warning/30",
  revision_requested: "bg-status-high/10 text-status-high border-status-high/30",
  resubmitted: "bg-accent-soft text-accent border-accent/40",
  success: "bg-status-success/10 text-status-success border-status-success/30",
  cancelled: "bg-surface-2 text-text-muted border-border-strong",
  on_hold: "bg-surface-2 text-text-muted border-border-strong",
  archived: "bg-surface-2 text-text-muted border-border-strong",
};
export const STATUS_LABELS = LABELS;

export function StatusBadge({ status, className }: { status: WorkStatus; className?: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium", STYLES[status], className)}>{LABELS[status]}</span>;
}
