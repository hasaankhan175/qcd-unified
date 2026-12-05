import type { WorkPriority } from "@/lib/database.types";
import { cn } from "@/lib/utils";

const STYLES: Record<WorkPriority, string> = {
  critical: "bg-status-critical text-white",
  high: "border border-status-high/40 bg-status-high/15 text-status-high",
  normal: "border border-border-strong bg-surface-2 text-text-secondary",
  low: "border border-border-subtle text-text-muted",
};
export function PriorityBadge({ priority, className }: { priority: WorkPriority; className?: string }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-sm px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide", STYLES[priority], className)}>
      {priority === "critical" && <span className="mr-1 h-1.5 w-1.5 animate-pulse rounded-full bg-white" />}
      {priority}
    </span>
  );
}
