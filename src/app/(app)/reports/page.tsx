import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { COMPANY_TZ } from "@/lib/config";
import { isAdmin } from "@/lib/permissions";
import { RangePicker, PRESETS } from "@/components/analytics/RangePicker";
import { ReportsClient, type ReportRow } from "@/components/analytics/ReportsClient";

type SP = { range?: string; from?: string; to?: string };
const num = (r: any): ReportRow => ({ ...r, assigned: Number(r.assigned), completed: Number(r.completed), with_revision: Number(r.with_revision), first_pass: Number(r.first_pass), rework: Number(r.rework), active_days: Number(r.active_days), active_now: Number(r.active_now), avg_minutes: r.avg_minutes == null ? null : Number(r.avg_minutes) });

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!isAdmin(me.role)) redirect("/dashboard");
  const supabase = await createServerSupabase();
  const preset = sp.range ?? "this_month";
  const args = { p_preset: preset, p_from: sp.from || null, p_to: sp.to || null, p_tz: COMPANY_TZ };
  const [period, today] = await Promise.all([
    supabase.rpc("get_employee_report", args),
    supabase.rpc("get_employee_report", { p_preset: "today", p_from: null, p_to: null, p_tz: COMPANY_TZ }),
  ]);
  const label = preset === "custom" ? `${sp.from ?? "…"} to ${sp.to ?? "…"}` : PRESETS.find(([v]) => v === preset)?.[1] ?? preset;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-lg font-semibold">Reports</h1><p className="text-xs text-text-secondary">Numbers are calculated from real workflow records, never page visits.</p></div>
        <RangePicker defaultPreset="this_month" />
      </div>
      <ReportsClient rows={((period.data as any[]) ?? []).map(num)} today={((today.data as any[]) ?? []).map(num)} args={args} label={label} />
    </div>
  );
}
