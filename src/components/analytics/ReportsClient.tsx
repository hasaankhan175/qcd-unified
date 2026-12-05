"use client";

import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { COMPANY_TZ } from "@/lib/config";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { REASON_LABELS } from "@/lib/labels";
import { downloadCSV, formatMinutes, friendlyError } from "@/lib/utils";
import { AnalyticsCard } from "@/components/analytics/AnalyticsCard";
import type { EmployeeRow } from "@/components/analytics/AnalyticsCharts";

export interface ReportRow extends EmployeeRow { role: string; rework: number; active_days: number }
interface Props { rows: ReportRow[]; today: ReportRow[]; args: { p_preset: string; p_from: string | null; p_to: string | null; p_tz: string }; label: string }

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "0%");
const perDay = (r: ReportRow) => (r.active_days ? (r.completed / r.active_days).toFixed(1) : "0");

export function ReportsClient({ rows, today, args, label }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const isVector = (r: ReportRow) => /vector/i.test(r.department ?? "");
  const t = { vector: today.filter(isVector).reduce((s, r) => s + r.completed, 0), digitizing: today.filter((r) => !isVector(r)).reduce((s, r) => s + r.completed, 0) };

  async function range() {
    const { data } = await supabase.rpc("resolve_range", args);
    const r = (data as any[])?.[0];
    return { from: r.range_from as string, to: r.range_to as string };
  }
  async function exporter(key: string, fn: () => Promise<Record<string, unknown>[]>, file: string) {
    setBusy(key);
    try {
      const data = await fn();
      if (!data.length) toast.error("There is no data to export for this period.");
      else downloadCSV(`${file}-${label.replace(/\s+/g, "-").toLowerCase()}`, data);
    } catch (e) { toast.error(friendlyError(e, "Export failed. Please try again.")); }
    setBusy(null);
  }
  const exportsList: [string, string, () => Promise<Record<string, unknown>[]>, string][] = [
    ["emp", "Employee productivity", async () => rows.map((r) => ({
      Employee: r.display_name, Department: r.department, Assigned: r.assigned, Completed: r.completed, Revisions: r.with_revision,
      "First pass success": r.first_pass, "Revision rate": pct(r.with_revision, r.completed), "Average completion": formatMinutes(r.avg_minutes), "Average designs/day": perDay(r) })), "employee-productivity"],
    ["daily", "Daily production", async () => today.map((r) => ({ Employee: r.display_name, Department: r.department, Completed: r.completed, Revisions: r.with_revision, "Avg time": formatMinutes(r.avg_minutes) })), "daily-production"],
    ["monthly", "Monthly production", async () => {
      const { data, error } = await supabase.rpc("get_analytics", { ...args, p_gran: "month" });
      if (error) throw error;
      return ((data as any).production as any[]).map((p) => ({ Month: p.bucket.slice(0, 7), Vector: p.vector, Digitizing: p.digitizing, Total: p.vector + p.digitizing }));
    }, "monthly-production"],
    ["dept", "Department performance", async () => {
      const m = new Map<string, { c: number; r: number; a: number }>();
      rows.forEach((r) => { const x = m.get(r.department) ?? { c: 0, r: 0, a: 0 }; x.c += r.completed; x.r += r.with_revision; x.a += r.assigned; m.set(r.department, x); });
      return [...m].map(([d, x]) => ({ Department: d, Assigned: x.a, Completed: x.c, "Needed revision": x.r, "First pass": x.c - x.r, "Revision rate": pct(x.r, x.c) }));
    }, "department-performance"],
    ["work", "Work history", async () => {
      const { from, to } = await range(); const out: Record<string, unknown>[] = [];
      for (let off = 0; off < 20000; off += 1000) {
        const { data, error } = await supabase.from("work_orders")
          .select("order_number,design_name,client_reference,work_type,priority,status,assigned_at,started_at,completed_at,revision_count,assignee:profiles!work_orders_current_assignee_fkey(display_name),department:departments(name)")
          .is("deleted_at", null).gte("assigned_at", from).lt("assigned_at", to).order("assigned_at").range(off, off + 999);
        if (error) throw error;
        (data as any[]).forEach((w) => out.push({ "Order ID": w.order_number, "File name": w.design_name, Client: w.client_reference, Type: w.work_type, Department: w.department?.name, "Assigned to": w.assignee?.display_name, Priority: w.priority, Status: w.status, "Assigned at": w.assigned_at, "Started at": w.started_at, "Completed at": w.completed_at, Revisions: w.revision_count }));
        if ((data as any[]).length < 1000) break;
      }
      return out;
    }, "work-history"],
    ["rev", "Revision report", async () => {
      const { from, to } = await range();
      const { data, error } = await supabase.from("revisions")
        .select("revision_number,reason,comment,created_at,resolved_at,work:work_orders(order_number),requester:profiles!revisions_requested_by_fkey(display_name),assignee:profiles!revisions_assigned_to_fkey(display_name)")
        .gte("created_at", from).lt("created_at", to).order("created_at").limit(20000);
      if (error) throw error;
      return (data as any[]).map((r) => ({ "Order ID": r.work?.order_number, Revision: r.revision_number, Reason: REASON_LABELS[r.reason as keyof typeof REASON_LABELS], Comment: r.comment, "Requested by": r.requester?.display_name, "Assigned to": r.assignee?.display_name, "Requested at": r.created_at, "Resubmitted at": r.resolved_at }));
    }, "revision-report"],
    ["act", "Activity summary", async () => {
      const { data, error } = await supabase.rpc("get_activity_summary", args);
      if (error) throw error;
      return (data as any[]).map((a) => ({ Employee: a.display_name, Role: a.role, Actions: a.actions, "First action": a.first_action, "Last action": a.last_action, "Days active": a.days_active }));
    }, "activity-summary"],
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="mb-2 text-sm font-semibold">Today&apos;s production</h2>
        <div className="grid grid-cols-3 gap-3"><AnalyticsCard label="Vector" value={`${t.vector} designs`} /><AnalyticsCard label="Digitizing" value={`${t.digitizing} designs`} /><AnalyticsCard label="Total" value={`${t.vector + t.digitizing} designs`} accent /></div>
        <Table className="mt-3" head={["Employee", "Completed", "Revisions", "Avg time"]} right={[1, 2, 3]}
          rows={today.filter((r) => r.completed > 0).map((r) => [r.display_name, r.completed, r.with_revision, formatMinutes(r.avg_minutes)])} empty="No approved work yet today." />
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Employee productivity — {label}</h2></div>
        <Table head={["Employee", "Department", "Assigned", "Completed", "Revisions", "First pass", "Revision rate", "Avg completion", "Avg/day"]} right={[2, 3, 4, 5, 6, 7, 8]}
          rows={rows.map((r) => [r.display_name, (r.department ?? "").replace(" Department", ""), r.assigned, r.completed, r.with_revision, r.first_pass, pct(r.with_revision, r.completed), formatMinutes(r.avg_minutes), perDay(r)])} empty="No employees found." />
      </div>

      <div className="no-print">
        <h2 className="mb-2 text-sm font-semibold">Export (CSV, opens in Excel)</h2>
        <div className="flex flex-wrap gap-2">
          {exportsList.map(([key, name, fn, file]) => <Button key={key} size="sm" loading={busy === key} onClick={() => exporter(key, fn, file)}><Download className="h-3.5 w-3.5" /> {name}</Button>)}
          <Button size="sm" onClick={() => window.print()}><Printer className="h-3.5 w-3.5" /> Print / Save as PDF</Button>
        </div>
        <p className="mt-2 text-[11px] text-text-muted">Times use {COMPANY_TZ}. Only approved (SUCCESS) work counts as completed.</p>
      </div>
    </div>
  );
}

function Table({ head, rows, right = [], empty, className }: { head: string[]; rows: (string | number)[][]; right?: number[]; empty: string; className?: string }) {
  return (
    <div className={`overflow-x-auto rounded-md border border-border-subtle bg-surface ${className ?? ""}`}>
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border-subtle bg-surface-2 text-text-secondary"><tr>{head.map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={i} className="border-b border-border-subtle last:border-0">{r.map((c, j) => <td key={j} className={`px-3 py-2 ${right.includes(j) ? "text-right font-mono" : j === 0 ? "font-medium" : "text-text-secondary"}`}>{c}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={head.length} className="px-3 py-8 text-center text-text-muted">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
