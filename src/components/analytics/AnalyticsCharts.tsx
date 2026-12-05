"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AnalyticsCard } from "@/components/analytics/AnalyticsCard";
import { REASON_LABELS } from "@/lib/labels";
import { STATUS_LABELS } from "@/components/work/StatusBadge";
import { formatMinutes } from "@/lib/utils";
import { EmptyState } from "@/components/ui/EmptyState";
import { BarChart3 } from "lucide-react";

export interface AnalyticsData {
  production: { bucket: string; vector: number; digitizing: number }[];
  kpis: Record<string, number | null>;
  queue: Record<string, number>;
  status_counts: Record<string, number>;
  reasons: { reason: string; count: number }[];
  departments: { name: string; completed: number; with_revision: number }[];
}
export interface EmployeeRow {
  profile_id: string; display_name: string; department: string; assigned: number; completed: number; with_revision: number;
  first_pass: number; avg_minutes: number | null; active_now: number;
}

const tip = { contentStyle: { background: "var(--bg-surface)", border: "1px solid var(--border-strong)", fontSize: 12, borderRadius: 4 } };
const COLORS = ["#f0b429", "#3b82f6", "#22c55e", "#f97316", "#a855f7", "#ef4444", "#14b8a6", "#6b7280"];
const axis = { stroke: "var(--text-muted)", fontSize: 11 };

export function AnalyticsCharts({ data, employees }: { data: AnalyticsData; employees: EmployeeRow[] }) {
  const k = data.kpis;
  const completed = Number(k.completed ?? 0);
  const firstPassRate = completed ? Math.round((Number(k.first_pass) / completed) * 100) : 0;
  const revisionRate = completed ? 100 - firstPassRate : 0;
  const avgRev = completed ? (Number(k.rework) / completed).toFixed(2) : "0";
  const status = Object.entries(data.status_counts).map(([s, c]) => ({ name: STATUS_LABELS[s as keyof typeof STATUS_LABELS] ?? s, value: c }));
  const reasons = data.reasons.map((r) => ({ name: REASON_LABELS[r.reason as keyof typeof REASON_LABELS] ?? r.reason, count: r.count }));
  const top = [...employees].filter((e) => e.completed > 0).slice(0, 10).map((e) => ({ name: e.display_name, Completed: e.completed }));
  const byLoad = [...employees].sort((a, b) => b.active_now - a.active_now);
  const highest = byLoad.slice(0, 5), lowest = [...byLoad].reverse().slice(0, 5);
  const quality = [...employees].filter((e) => e.completed > 0).map((e) => ({ ...e, rate: Math.round((e.with_revision / e.completed) * 100) })).sort((a, b) => b.rate - a.rate);

  if (!completed && !data.production.length && !status.length) return <EmptyState icon={BarChart3} title="No production data in this period." hint="Approved (SUCCESS) work appears here." />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <AnalyticsCard label="Total designs" value={completed} accent />
        <AnalyticsCard label="Vector designs" value={Number(k.vector_total ?? 0)} />
        <AnalyticsCard label="Digitizing designs" value={Number(k.digitizing_total ?? 0)} />
        <AnalyticsCard label="Avg completion" value={formatMinutes(k.avg_completion_minutes)} />
        <AnalyticsCard label="Avg queue time" value={formatMinutes(k.avg_queue_minutes)} sublabel="assigned → started" />
        <AnalyticsCard label="Overdue now" value={data.queue.overdue ?? 0} danger={(data.queue.overdue ?? 0) > 0} />
      </div>

      <Card title="Production by department"><ResponsiveContainer width="100%" height={280}>
        <AreaChart data={data.production}>
          <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" /><XAxis dataKey="bucket" {...axis} /><YAxis {...axis} allowDecimals={false} />
          <Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
          <Area type="monotone" dataKey="vector" name="Vector" stackId="1" stroke="#f0b429" fill="#f0b42955" />
          <Area type="monotone" dataKey="digitizing" name="Digitizing" stackId="1" stroke="#3b82f6" fill="#3b82f655" />
        </AreaChart></ResponsiveContainer></Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Department comparison"><ResponsiveContainer width="100%" height={240}>
          <BarChart data={data.departments}><CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" /><XAxis dataKey="name" {...axis} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="completed" name="Completed" fill="#f0b429" radius={[3, 3, 0, 0]} /><Bar dataKey="with_revision" name="Needed revision" fill="#f97316" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></Card>
        <Card title="Work by status (assigned in period)">
          {status.length ? <ResponsiveContainer width="100%" height={240}><PieChart><Pie data={status} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
            {status.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer> : <p className="py-16 text-center text-xs text-text-muted">No data.</p>}
        </Card>
      </div>

      <Card title="Top producers"><ResponsiveContainer width="100%" height={Math.max(180, top.length * 34)}>
        <BarChart data={top} layout="vertical" margin={{ left: 20 }}><CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="name" {...axis} width={110} /><Tooltip {...tip} />
          <Bar dataKey="Completed" fill="#f0b429" radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer></Card>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Quality control</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <AnalyticsCard label="First-pass approvals" value={Number(k.first_pass ?? 0)} accent sublabel={`${firstPassRate}% first-pass success rate`} />
          <AnalyticsCard label="Revision rate" value={`${revisionRate}%`} sublabel={`${k.with_revision ?? 0} designs needed revision`} />
          <AnalyticsCard label="Avg revisions / design" value={avgRev} />
          <AnalyticsCard label="Rework volume" value={Number(k.rework ?? 0)} sublabel="revision requests" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title="Most common revision reasons">{reasons.length ? <ResponsiveContainer width="100%" height={Math.max(160, reasons.length * 34)}>
            <BarChart data={reasons} layout="vertical" margin={{ left: 30 }}><CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="name" {...axis} width={140} /><Tooltip {...tip} /><Bar dataKey="count" fill="#f97316" radius={[0, 3, 3, 0]} /></BarChart></ResponsiveContainer>
            : <p className="py-12 text-center text-xs text-text-muted">No revisions in this period.</p>}</Card>
          <Card title="Revision % by employee">
            <div className="max-h-72 overflow-y-auto"><table className="w-full text-xs"><thead className="text-left text-text-muted"><tr><th className="py-1.5">Employee</th><th className="text-right">Completed</th><th className="text-right">Revision %</th></tr></thead>
              <tbody>{quality.map((e) => <tr key={e.profile_id} className="border-t border-border-subtle"><td className="py-1.5">{e.display_name}</td><td className="text-right font-mono">{e.completed}</td><td className={`text-right font-mono ${e.rate >= 25 ? "text-status-critical" : ""}`}>{e.rate}%</td></tr>)}
                {!quality.length && <tr><td colSpan={3} className="py-8 text-center text-text-muted">No data.</td></tr>}</tbody></table></div>
          </Card>
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">Workload</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <AnalyticsCard label="Pending (not started)" value={data.queue.pending ?? 0} />
          <AnalyticsCard label="In progress" value={data.queue.in_progress ?? 0} />
          <AnalyticsCard label="In review" value={data.queue.in_review ?? 0} />
          <AnalyticsCard label="In revision" value={data.queue.revision ?? 0} />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card title="Highest workload"><Load list={highest} /></Card>
          <Card title="Lowest workload"><Load list={lowest} /></Card>
        </div>
      </div>
    </div>
  );
}
const Load = ({ list }: { list: EmployeeRow[] }) => (
  <div className="space-y-1.5 text-xs">{list.map((e) => <div key={e.profile_id} className="flex justify-between"><span>{e.display_name}</span><span className="font-mono text-text-secondary">{e.active_now} active</span></div>)}{!list.length && <p className="text-text-muted">No data.</p>}</div>
);
const Card = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-md border border-border-subtle bg-surface p-4"><h3 className="mb-3 text-sm font-semibold">{title}</h3>{children}</div>
);
