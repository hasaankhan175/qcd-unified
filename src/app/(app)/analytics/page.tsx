import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { COMPANY_TZ } from "@/lib/config";
import { isAdmin } from "@/lib/permissions";
import { RangePicker } from "@/components/analytics/RangePicker";
import { AnalyticsView } from "@/components/analytics/AnalyticsView";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import type { AnalyticsData, EmployeeRow } from "@/components/analytics/AnalyticsCharts";

type SP = { range?: string; from?: string; to?: string; gran?: string };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!isAdmin(me.role)) redirect("/dashboard");   // company-wide analytics are Admin-only
  const supabase = await createServerSupabase();
  const args = { p_preset: sp.range ?? "last_30", p_from: sp.from || null, p_to: sp.to || null, p_tz: COMPANY_TZ };

  const [a, e] = await Promise.all([
    supabase.rpc("get_analytics", { ...args, p_gran: sp.gran ?? "day" }),
    supabase.rpc("get_employee_report", args),
  ]);
  const data = (a.data ?? { production: [], kpis: {}, queue: {}, status_counts: {}, reasons: [], departments: [] }) as AnalyticsData;
  const employees = (((e.data as any[]) ?? []).map((r) => ({ ...r, assigned: Number(r.assigned), completed: Number(r.completed), with_revision: Number(r.with_revision), first_pass: Number(r.first_pass), active_now: Number(r.active_now), avg_minutes: r.avg_minutes == null ? null : Number(r.avg_minutes) }))) as EmployeeRow[];

  return (
    <div className="space-y-5">
      <LiveRefresh channel="analytics" sources={[{ table: "work_orders" }]} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-lg font-semibold">Analytics</h1><p className="text-xs text-text-secondary">Company-wide · counts approved (SUCCESS) work only</p></div>
        <RangePicker defaultPreset="last_30" showGranularity />
      </div>
      {a.error && <p className="text-xs text-status-critical">Could not load analytics.</p>}
      <AnalyticsView data={data} employees={employees} />
    </div>
  );
}
