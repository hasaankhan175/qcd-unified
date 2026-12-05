import type { CustomerOrderStatus, OrderService, OrderSpeed } from "@/lib/database.types";

/** What the CUSTOMER sees. Production steps (assigned, in progress, review...) are deliberately never shown. */
export const CUSTOMER_STATUS_LABELS: Record<CustomerOrderStatus, string> = {
  submitted: "Submitted",
  preview_sent: "Preview ready",
  changes_requested: "Changes requested",
  completed: "Completed",
  cancelled: "Cancelled",
};
export const CUSTOMER_STATUS_STYLES: Record<CustomerOrderStatus, string> = {
  submitted: "bg-status-normal/10 text-status-normal border-status-normal/30",
  preview_sent: "bg-accent-soft text-accent border-accent/40",
  changes_requested: "bg-status-high/10 text-status-high border-status-high/30",
  completed: "bg-status-success/10 text-status-success border-status-success/30",
  cancelled: "bg-surface-2 text-text-muted border-border-strong",
};
export const SERVICE_LABELS: Record<OrderService, string> = { vector: "Vector Art", embroidery: "Embroidery Digitizing" };
export const SPEED_LABELS: Record<OrderSpeed, string> = { regular: "Regular", rush: "Rush" };

export function formatMoney(amount: number | string | null | undefined, currency = "USD"): string {
  if (amount == null || amount === "") return "—";
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(amount)); }
  catch { return `${currency} ${Number(amount).toFixed(2)}`; }
}

/** Human labels for the order "specs" the customer filled in. */
export const SPEC_LABELS: Record<string, string> = {
  size: "Size", colors: "Colours / thread", placement: "Placement", fabric: "Fabric", formats: "Formats needed",
};
