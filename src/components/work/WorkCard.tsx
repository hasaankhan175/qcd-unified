import Link from "next/link";
import { ImageOff } from "lucide-react";
import type { WorkRow } from "@/lib/database.types";
import { StatusBadge } from "@/components/work/StatusBadge";
import { PriorityBadge } from "@/components/work/PriorityBadge";
import { deadlineLabel, elapsedLabel, isOverdue } from "@/lib/utils";

const ACTION: Partial<Record<WorkRow["status"], string>> = {
  assigned: "Start Working", accepted: "Start Working", in_progress: "Continue", revision_requested: "Start Revision",
};

/** Grid card: thumbnail, Order ID, file name, assignee, status, time elapsed, priority. */
export function WorkCard({ work, showAssignee = true, showAction }: { work: WorkRow; showAssignee?: boolean; showAction?: boolean }) {
  const overdue = isOverdue(work);
  const action = showAction ? ACTION[work.status] : undefined;
  // Artists / digitizers (showAction) get a stripped card: order no, order name, file thumbnail, time.
  const revision = work.revision_count > 0 && ["revision_requested", "in_progress"].includes(work.status);
  if (showAction) {
    return (
      <Link href={`/work/${work.id}`} className={`block overflow-hidden rounded-md border-2 transition-colors ${revision ? "border-status-high bg-status-high/20 hover:bg-status-high/30" : "border-border-subtle bg-surface hover:border-border-strong"}`}>
        {revision && <div className="bg-status-high py-1 text-center text-[11px] font-bold uppercase tracking-widest text-white">Revision</div>}
        <div className="flex h-28 items-center justify-center bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {work.thumbnail_url ? <img src={work.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-6 w-6 text-text-muted" />}
        </div>
        <div className="space-y-1.5 p-3">
          <span className="block truncate font-mono text-sm font-semibold text-accent">{work.order_number}</span>
          <p className="truncate text-xs text-text-primary">{work.design_name ?? work.work_type}</p>
          <p className="text-[10px] text-text-muted" suppressHydrationWarning>{elapsedLabel(work)}</p>
          {action && <div className="rounded-sm bg-accent py-1.5 text-center text-xs font-medium text-accent-foreground">{action}</div>}
        </div>
      </Link>
    );
  }
  return (
    <Link href={`/work/${work.id}`} className="block overflow-hidden rounded-md border border-border-subtle bg-surface transition-colors hover:border-border-strong">
      <div className="flex h-28 items-center justify-center bg-surface-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {work.thumbnail_url ? <img src={work.thumbnail_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-6 w-6 text-text-muted" />}
      </div>
      <div className="space-y-1.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-sm font-semibold text-accent">{work.order_number}</span>
          <PriorityBadge priority={work.priority} />
        </div>
        <p className="truncate text-xs text-text-secondary">{work.design_name ?? work.work_type}</p>
        {showAssignee && <p className="truncate text-[11px] text-text-muted">{work.assignee?.display_name ?? "Unassigned"}</p>}
        <div className="flex items-center justify-between gap-2">
          <StatusBadge status={work.status} />
          <span className="text-[10px] text-text-muted" suppressHydrationWarning>{elapsedLabel(work)}</span>
        </div>
        {work.deadline && <p className={`text-[10px] ${overdue ? "font-medium text-status-critical" : "text-text-muted"}`} suppressHydrationWarning>{deadlineLabel(work.deadline, work.status)}</p>}
        {action && <div className="rounded-sm bg-accent py-1.5 text-center text-xs font-medium text-accent-foreground">{action}</div>}
      </div>
    </Link>
  );
}
