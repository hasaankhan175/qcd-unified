import type { CustomerOrderStatus } from "@/lib/database.types";
import { CUSTOMER_STATUS_LABELS, CUSTOMER_STATUS_STYLES } from "@/lib/customer-labels";
import { cn } from "@/lib/utils";

export function CustomerStatusBadge({ status, className }: { status: CustomerOrderStatus; className?: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-[11px] font-medium", CUSTOMER_STATUS_STYLES[status], className)}>{CUSTOMER_STATUS_LABELS[status]}</span>;
}
export function SpeedTag({ speed }: { speed: "regular" | "rush" }) {
  return <span className={cn("inline-flex rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", speed === "rush" ? "border-status-high/40 bg-status-high/10 text-status-high" : "border-border-strong text-text-muted")}>{speed === "rush" ? "Rush" : "Regular"}</span>;
}
