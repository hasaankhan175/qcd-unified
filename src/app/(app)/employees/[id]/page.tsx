import { notFound } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { attachThumbnails, WORK_SELECT } from "@/lib/data";
import { COMPANY_TZ } from "@/lib/config";
import { ROLE_LABELS, isAdmin, isManager } from "@/lib/permissions";
import { formatMinutes } from "@/lib/utils";
import { AnalyticsCard } from "@/components/analytics/AnalyticsCard";
import { EmployeeProfileActions } from "@/components/employees/EmployeeProfileActions";
import { WorkHistory } from "@/components/employees/WorkHistory";
import { Avatar } from "@/components/ui/Avatar";
import { Pagination } from "@/components/ui/Pagination";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import type { Profile, WorkRow } from "@/lib/database.types";

const SIZE = 20;

export default async function EmployeeProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ hp?: string }> }) {
  const { id } = await params; const { hp } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await getCurrentProfile();
  const supabase = await createServerSupabase();
  const { data } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const emp = data as Profile;
  const page = Math.max(1, Number(hp) || 1);

  const [statsRes, history, deptRes, reportRes] = await Promise.all([
    supabase.rpc("get_employee_stats", { p_profile: id, p_tz: COMPANY_TZ }),
    supabase.from("work_orders").select(WORK_SELECT, { count: "estimated" }).eq("current_assignee", id).eq("status", "success").is("deleted_at", null)
      .order("completed_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE - 1),
    emp.department_id ? supabase.from("departments").select("name").eq("id", emp.department_id).maybeSingle() : Promise.resolve({ data: null }),
    isManager(me.role) ? supabase.rpc("get_employee_report", { p_preset: "this_month", p_tz: COMPANY_TZ }) : Promise.resolve({ data: null }),
  ]);
  const s = (statsRes.data ?? {}) as Record<string, number>;
  const rows = await attachThumbnails((history.data as WorkRow[]) ?? []);
  const rep = ((reportRes.data as any[]) ?? []).find((r) => r.profile_id === id);
  const isSelf = me.id === id;
  const avgPerDay = s.active_days ? (s.completed_all / s.active_days).toFixed(1) : "0";
  const revisionRate = s.completed_all ? Math.round((s.with_revision / s.completed_all) * 100) : 0;
  const successRate = s.completed_all ? 100 - revisionRate : 0;
  const month = new Date().toLocaleString(undefined, { month: "long", year: "numeric", timeZone: COMPANY_TZ });

  return (
    <div className="space-y-5">
      <LiveRefresh channel={`emp:${id}`} sources={[{ table: "work_orders", filter: `current_assignee=eq.${id}` }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Avatar name={emp.display_name} src={emp.avatar_url} size={56} />
          <div>
            <h1 className="text-lg font-semibold">{emp.display_name}</h1>
            <p className="text-xs text-text-secondary">{ROLE_LABELS[emp.role]}{deptRes.data ? ` · ${(deptRes.data as any).name}` : ""}{emp.employee_id ? ` · ID ${emp.employee_id}` : ""}</p>
            <p className="text-[11px] text-text-muted">{emp.joining_date ? `Joined ${new Date(emp.joining_date).toLocaleDateString()} · ` : ""}<span className="capitalize">{emp.status}</span>{isAdmin(me.role) && ` · login: ${emp.username}`}</p>
          </div>
        </div>
        {isAdmin(me.role) && <EmployeeProfileActions employee={emp} isSelf={isSelf} />}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <AnalyticsCard label="Active tasks" value={s.active ?? 0} />
        <AnalyticsCard label="Pending reviews" value={s.pending_review ?? 0} />
        <AnalyticsCard label="Revision tasks" value={s.revision_tasks ?? 0} />
        <AnalyticsCard label="Overdue tasks" value={s.overdue ?? 0} danger={(s.overdue ?? 0) > 0} />
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Productivity <span className="font-normal text-text-muted">· approved (SUCCESS) work only</span></h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <AnalyticsCard label="Today" value={s.completed_today ?? 0} accent />
          <AnalyticsCard label="This week" value={s.completed_week ?? 0} />
          <AnalyticsCard label="This month" value={s.completed_month ?? 0} />
          <AnalyticsCard label="Last 3 months" value={s.completed_3m ?? 0} />
          <AnalyticsCard label="All time" value={s.completed_all ?? 0} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <AnalyticsCard label="Avg designs / day" value={avgPerDay} />
          <AnalyticsCard label="Avg completion" value={formatMinutes(s.avg_minutes)} />
          <AnalyticsCard label="Revision %" value={`${revisionRate}%`} />
          <AnalyticsCard label="Success %" value={`${successRate}%`} />
          <AnalyticsCard label="Rework count" value={s.rework ?? 0} />
          <AnalyticsCard label="Total assigned" value={s.total_assigned ?? 0} />
          <AnalyticsCard label="Total completed" value={s.completed_all ?? 0} />
        </div>
      </div>

      {rep && (
        <div className="rounded-md border border-border-subtle bg-surface p-4">
          <h2 className="mb-3 text-sm font-semibold">Productivity report — {month}</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            {[["Assigned", rep.assigned], ["Completed", rep.completed], ["Revisions", rep.with_revision], ["First-pass success", rep.first_pass],
              ["Revision rate", `${rep.completed ? Math.round((rep.with_revision / rep.completed) * 100) : 0}%`], ["Average completion", formatMinutes(rep.avg_minutes)],
              ["Average designs/day", rep.active_days ? (rep.completed / rep.active_days).toFixed(1) : "0"]].map(([k, v]) => (
              <div key={String(k)}><dt className="text-[10px] uppercase tracking-wide text-text-muted">{k}</dt><dd className="font-mono text-sm font-semibold">{String(v)}</dd></div>
            ))}
          </dl>
        </div>
      )}

      <WorkHistory rows={rows} />
      <Pagination total={history.count ?? rows.length} page={page} pageSize={SIZE} param="hp" />
    </div>
  );
}
