// Hand-written types mirroring supabase/migrations. (Optionally regenerate with `supabase gen types`.)
export type UserRole = "admin" | "head_vector" | "head_digitizing" | "vector_artist" | "digitizer" | "salesperson";
export type UserStatus = "active" | "inactive" | "suspended";
export type WorkStatus =
  | "assigned" | "accepted" | "in_progress" | "submitted" | "under_review" | "revision_requested"
  | "resubmitted" | "success" | "cancelled" | "on_hold" | "archived";
export type WorkPriority = "critical" | "high" | "normal" | "low";
export type FileCategory = "source" | "working" | "submitted" | "revision" | "final" | "reference";
export type NotificationType =
  | "work_assigned" | "work_started" | "work_submitted" | "revision_requested" | "work_success"
  | "message" | "group_message" | "system";
export type RevisionReason =
  | "incorrect_tracing" | "missing_detail" | "wrong_dimensions" | "poor_cleanup" | "incorrect_stitch_settings"
  | "thread_issue" | "color_issue" | "file_format_issue" | "client_requirement_missed" | "other";

export interface Profile {
  id: string; auth_user_id: string; employee_id: string | null; full_name: string; display_name: string;
  username: string; role: UserRole; department_id: string | null; joining_date: string | null;
  phone: string | null; email: string | null; avatar_url: string | null; status: UserStatus;
  must_change_password: boolean; created_at: string; updated_at: string;
}
export interface PublicProfile { id: string; display_name: string; role: UserRole; avatar_url: string | null }
export interface Department { id: string; name: string; code: string; active: boolean }

export interface WorkOrder {
  id: string; work_number: string; order_number: string; design_name: string | null;
  client_reference: string | null; department_id: string; work_type: string; priority: WorkPriority;
  status: WorkStatus; thumbnail_path: string | null; notes: string | null; required_file_types: string[];
  assigned_by: string; current_assignee: string | null; parent_assignee: string | null; self_handled: boolean;
  approved_by: string | null; final_version: number | null; deadline: string | null; assigned_at: string;
  accepted_at: string | null; started_at: string | null; submitted_at: string | null;
  first_submitted_at: string | null; revision_requested_at: string | null; resubmitted_at: string | null;
  completed_at: string | null; revision_count: number; deleted_at: string | null; deleted_by: string | null;
  created_at: string; updated_at: string;
}
/** A work order as shown in lists: joined names + a short-lived signed thumbnail URL. */
export interface WorkRow extends WorkOrder {
  assignee?: { display_name: string; avatar_url: string | null } | null;
  department?: { name: string; code: string } | null;
  thumbnail_url?: string | null;
}
export interface WorkFile {
  id: string; work_id: string; uploaded_by: string; file_name: string; storage_path: string; file_type: string;
  file_category: FileCategory; version: number; is_required: boolean; file_size: number | null; created_at: string;
}
export interface Revision {
  id: string; work_id: string; revision_number: number; requested_by: string; assigned_to: string | null;
  reason: RevisionReason; comment: string; created_at: string; started_at: string | null; resolved_at: string | null;
}
export interface WorkComment { id: string; work_id: string; user_id: string; comment: string; created_at: string }
export interface WorkAssignment {
  id: string; work_id: string; assigned_by: string; assigned_to: string; assigned_at: string;
  accepted_at: string | null; started_at: string | null; ended_at: string | null; reason: string | null;
}
export interface NotificationRow {
  id: string; recipient_id: string; type: NotificationType; title: string; message: string;
  work_id: string | null; read: boolean; created_at: string;
}
export interface AuditLog {
  id: string; user_id: string | null; action: string; entity_type: string; entity_id: string | null;
  metadata: Record<string, any>; previous_value: any; new_value: any; ip_address: string | null;
  user_agent: string | null; created_at: string;
  user?: { display_name: string } | null;
}
export interface WorkloadRow {
  id: string; display_name: string; role: UserRole; avatar_url: string | null; active: number;
  pending_review: number; completed_today: number; avg_minutes: number | null;
}
export type Database = any;

// ---------- customer portal ----------
export type CustomerOrderStatus = "submitted" | "preview_sent" | "changes_requested" | "completed" | "cancelled";
export type OrderService = "vector" | "embroidery";
export type OrderSpeed = "regular" | "rush";
export interface Customer {
  id: string; auth_user_id: string; full_name: string; company: string | null; email: string; phone: string | null;
  status: "active" | "disabled"; created_at: string;
}
export interface CustomerOrder {
  id: string; order_no: string; customer_id: string; order_name: string; service: OrderService; speed: OrderSpeed;
  status: CustomerOrderStatus; instructions: string | null; specs: Record<string, string>; price: number | null; currency: string;
  work_id: string | null; submitted_at: string; preview_sent_at: string | null; approved_at: string | null;
  completed_at: string | null; created_at: string; updated_at: string;
  customer?: { full_name: string; company: string | null; email: string; phone: string | null } | null;
}
export interface CustomerOrderFile { id: string; order_id: string; storage_path: string; file_name: string; file_size: number | null; mime: string | null; created_at: string }
export interface CustomerMessage {
  id: string; customer_id: string; order_id: string | null; sender_kind: "customer" | "staff"; sender_profile_id: string | null;
  sender_name: string | null; body: string; created_at: string; read_by_customer_at: string | null; read_by_staff_at: string | null;
}
export interface CustomerInvoice {
  id: string; invoice_no: string; order_id: string; customer_id: string; amount: number; currency: string;
  issued_at: string | null; created_at: string; order?: { order_no: string; order_name: string } | null;
}
export interface CustomerNotification { id: string; customer_id: string; order_id: string | null; title: string; body: string; read: boolean; created_at: string }
export interface WorkPreview { work_id: string; before_path: string | null; after_path: string; set_by: string | null; set_at: string }

