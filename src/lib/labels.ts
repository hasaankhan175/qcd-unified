import type { RevisionReason } from "@/lib/database.types";

export const REASON_LABELS: Record<RevisionReason, string> = {
  incorrect_tracing: "Incorrect tracing", missing_detail: "Missing detail", wrong_dimensions: "Wrong dimensions",
  poor_cleanup: "Poor cleanup", incorrect_stitch_settings: "Incorrect stitch settings", thread_issue: "Thread issue",
  color_issue: "Color issue", file_format_issue: "File format issue", client_requirement_missed: "Client requirement missed", other: "Other",
};

export const ACTION_LABELS: Record<string, string> = {
  assign_work: "Assigned work", assign_work_to: "Reassigned work", head_take_personally: "Head took the work personally",
  accept_work: "Accepted work", start_working: "Started working", start_revision: "Started revision", submit_work: "Submitted work",
  resubmit_work: "Resubmitted work", start_review: "Started review", request_revision: "Requested revision",
  approve_work: "Approved work (Success)", set_priority: "Changed priority", hold_work: "Put work on hold",
  resume_work: "Resumed work", cancel_work: "Cancelled work", archive_work: "Archived work", delete_work: "Deleted work",
  restore_work: "Restored work", download_file: "Downloaded file", create_employee: "Created employee",
  update_employee: "Edited employee", reset_password: "Reset a password", set_employee_status: "Changed employee status",
  assign_customer_order: "Assigned a customer order", edit_customer_order: "Edited a customer order", set_order_price: "Set an order price",
  cancel_customer_order: "Cancelled a customer order", set_customer_preview: "Chose the customer preview", send_preview: "Sent preview to customer",
  reopen_for_customer: "Sent work back after customer changes", customer_approve: "Customer approved the order",
};
