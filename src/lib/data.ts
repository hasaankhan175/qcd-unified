import { createServerSupabase } from "@/lib/supabase/server";
import type { Profile, WorkRow, WorkloadRow } from "@/lib/database.types";
import { COMPANY_TZ, PAGE_SIZE } from "@/lib/config";
import { isAdmin, isHead } from "@/lib/permissions";
import { cleanSearch, nextDayYMD, zonedDayStartISO } from "@/lib/utils";

export const WORK_SELECT =
  "*, assignee:profiles!work_orders_current_assignee_fkey(display_name,avatar_url), department:departments(name,code)";

export interface WorkFilters {
  q?: string; status?: string; priority?: string; department?: string; assignee?: string; assignedBy?: string;
  workType?: string; from?: string; to?: string; deadline?: string; revisions?: string; deleted?: boolean;
  queue?: string; sort?: string; page?: number; pageSize?: number; activeOnly?: boolean; statuses?: string[];
}

const QUEUES: Record<string, string[]> = {
  new: ["assigned", "accepted"], progress: ["in_progress"], revision: ["revision_requested"],
  submitted: ["submitted", "under_review", "resubmitted"], done: ["success"],
};
const DONE = "(success,cancelled,archived)";

/** Signs thumbnails in ONE round trip (RLS decides which ones this user may see). */
export async function attachThumbnails(rows: WorkRow[]): Promise<WorkRow[]> {
  const paths = [...new Set(rows.map((r) => r.thumbnail_path).filter(Boolean))] as string[];
  if (!paths.length) return rows;
  const supabase = await createServerSupabase();
  const { data } = await supabase.storage.from("work-thumbnails").createSignedUrls(paths, 3600);
  const map = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
  return rows.map((r) => ({ ...r, thumbnail_url: r.thumbnail_path ? map.get(r.thumbnail_path) ?? null : null }));
}

/** Server-side filtering + pagination. The browser never loads the whole table. */
export async function queryWork(profile: Profile, f: WorkFilters = {}): Promise<{ rows: WorkRow[]; total: number }> {
  const supabase = await createServerSupabase();
  const pageSize = f.pageSize ?? PAGE_SIZE;
  const page = Math.max(1, f.page ?? 1);
  let q = supabase.from("work_orders").select(WORK_SELECT, { count: "estimated" });

  q = f.deleted ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (isHead(profile.role) && profile.department_id) q = q.eq("department_id", profile.department_id);
  if (!isAdmin(profile.role) && !isHead(profile.role)) q = q.eq("current_assignee", profile.id);

  const term = cleanSearch(f.q ?? "");
  if (term.length >= 1) {
    q = q.or(`order_number.ilike.%${term}%,design_name.ilike.%${term}%,client_reference.ilike.%${term}%,work_type.ilike.%${term}%`);
  }
  const statuses = f.queue && QUEUES[f.queue] ? QUEUES[f.queue] : f.statuses ?? (f.status ? [f.status] : null);
  if (statuses) q = q.in("status", statuses);
  if (f.activeOnly) q = q.not("status", "in", DONE);
  if (f.priority) q = q.eq("priority", f.priority);
  if (f.department && isAdmin(profile.role)) q = q.eq("department_id", f.department);
  if (f.assignee) q = q.eq("current_assignee", f.assignee);
  if (f.assignedBy) q = q.eq("assigned_by", f.assignedBy);
  if (f.workType) q = q.ilike("work_type", `%${cleanSearch(f.workType)}%`);
  if (f.from) q = q.gte("assigned_at", zonedDayStartISO(f.from, COMPANY_TZ));
  if (f.to) q = q.lt("assigned_at", zonedDayStartISO(nextDayYMD(f.to), COMPANY_TZ));
  if (f.deadline === "overdue") q = q.lt("deadline", new Date().toISOString()).not("status", "in", DONE);
  if (f.deadline === "soon") {
    q = q.gte("deadline", new Date().toISOString()).lt("deadline", new Date(Date.now() + 86400000).toISOString()).not("status", "in", DONE);
  }
  if (f.deadline === "none") q = q.is("deadline", null);
  if (f.revisions === "has") q = q.gt("revision_count", 0);
  if (f.revisions === "none") q = q.eq("revision_count", 0);

  switch (f.sort) {
    case "oldest": q = q.order("assigned_at", { ascending: true }); break;
    case "priority":
      q = q.order("priority", { ascending: true }).order("deadline", { ascending: true, nullsFirst: false }).order("assigned_at", { ascending: true }); break;
    case "deadline": q = q.order("deadline", { ascending: true, nullsFirst: false }).order("assigned_at", { ascending: true }); break;
    default: q = q.order("assigned_at", { ascending: false });
  }
  const { data, count, error } = await q.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) console.error("queryWork:", error.message);
  const rows = await attachThumbnails((data as WorkRow[]) ?? []);
  return { rows, total: count ?? rows.length };
}

export async function getDashboardStats() {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("get_dashboard_stats", { p_tz: COMPANY_TZ });
  if (error) console.error("getDashboardStats:", error.message);
  return (data ?? {}) as Record<string, number>;
}

export async function getWorkload(departmentId: string): Promise<WorkloadRow[]> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc("get_department_workload", { p_department: departmentId, p_tz: COMPANY_TZ });
  if (error) console.error("getWorkload:", error.message);
  return ((data as any[]) ?? []).map((r) => ({
    ...r, active: Number(r.active), pending_review: Number(r.pending_review),
    completed_today: Number(r.completed_today), avg_minutes: r.avg_minutes == null ? null : Number(r.avg_minutes),
  }));
}
