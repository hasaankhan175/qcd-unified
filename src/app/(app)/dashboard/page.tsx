import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CheckCircle2, Hourglass, Layers, ListTodo, PenTool, RefreshCcw, Users, Inbox } from "lucide-react";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { getDashboardStats, getWorkload, queryWork } from "@/lib/data";
import { isAdmin, isHead, ROLE_LABELS } from "@/lib/permissions";
import { AnalyticsCard } from "@/components/analytics/AnalyticsCard";
import { WorkTable } from "@/components/work/WorkTable";
import { WorkCard } from "@/components/work/WorkCard";
import { WorkloadBoard } from "@/components/employees/WorkloadBoard";
import { AssignWorkButton } from "@/components/work/WorkPageClient";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Department } from "@/lib/database.types";

export default async function DashboardPage() {
  const me = await getCurrentProfile();
  if (me.role === "salesperson") redirect("/orders");
  const admin = isAdmin(me.role), head = isHead(me.role);
  const supabase = await createServerSupabase();

  const [stats, live, review, decide, workload, depts] = await Promise.all([
    getDashboardStats(),
    queryWork(me, { activeOnly: true, sort: admin || head ? "oldest" : "priority", pageSize: admin || head ? 20 : 24 }),
    head || admin ? queryWork(me, { statuses: ["submitted", "under_review", "resubmitted"], sort: "oldest", pageSize: 10 }) : Promise.resolve(null),
    head ? queryWork(me, { assignee: me.id, statuses: ["assigned"], sort: "oldest", pageSize: 10 }) : Promise.resolve(null),
    head && me.department_id ? getWorkload(me.department_id) : Promise.resolve([]),
    admin || head ? supabase.from("departments").select("*").eq("active", true) : Promise.resolve({ data: [] }),
  ]);
  const s = (k: string) => stats[k] ?? 0;
  const pendingDecision = (decide?.rows ?? []).filter((w) => !w.self_handled);

  const sources = admin ? [{ table: "work_orders" }]
    : head ? [{ table: "work_orders", filter: `department_id=eq.${me.department_id}` }]
    : [{ table: "work_orders", filter: `current_assignee=eq.${me.id}` }];

  return (
    <div className="space-y-6">
      <LiveRefresh channel="dashboard" sources={sources} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Welcome back, {me.display_name.split(" ")[0]}</h1>
          <p className="text-xs text-text-secondary" suppressHydrationWarning>{ROLE_LABELS[me.role]} · {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
        </div>
        {(admin || head) && <AssignWorkButton profile={me} departments={(depts.data as Department[]) ?? []} />}
      </div>

      {admin && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <AnalyticsCard label="Active employees" value={s("active_employees")} icon={Users} href="/employees" />
          <AnalyticsCard label="Vector artists" value={s("vector_artists")} icon={PenTool} />
          <AnalyticsCard label="Digitizers" value={s("digitizers")} icon={Layers} />
          <AnalyticsCard label="Heads" value={s("heads")} icon={Users} />
          <AnalyticsCard label="Assigned today" value={s("assigned_today")} icon={ListTodo} accent />
          <AnalyticsCard label="Overdue" value={s("overdue")} icon={AlertTriangle} danger={s("overdue") > 0} href="/work?deadline=overdue" />
        </div>
      )}

      {!admin && !head && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">Today</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <AnalyticsCard label="Assigned" value={s("assigned_today")} icon={ListTodo} />
            <AnalyticsCard label="Completed" value={s("completed_today")} icon={CheckCircle2} accent />
            <AnalyticsCard label="In progress" value={s("in_progress")} icon={Hourglass} />
            <AnalyticsCard label="Revision" value={s("revision_pending")} icon={RefreshCcw} danger={s("revision_pending") > 0} />
            <AnalyticsCard label="Pending" value={s("assigned")} icon={Inbox} />
          </div>
        </div>
      )}

      {(admin || head) && (
        <div>
          {head && <h2 className="mb-2 text-sm font-semibold">Department queue</h2>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <AnalyticsCard label="Assigned" value={s("assigned")} icon={Inbox} href="/work?queue=new" />
            <AnalyticsCard label="In progress" value={s("in_progress")} icon={Hourglass} accent href="/work?status=in_progress" />
            <AnalyticsCard label="Awaiting review" value={s("awaiting_review")} icon={ListTodo} href="/work?status=submitted" />
            <AnalyticsCard label="Revision pending" value={s("revision_pending")} icon={RefreshCcw} href="/work?status=revision_requested" />
            <AnalyticsCard label="Completed today" value={s("completed_today")} icon={CheckCircle2} />
            <AnalyticsCard label="Completed this month" value={s("completed_month")} icon={CheckCircle2} />
          </div>
        </div>
      )}

      {head && pendingDecision.length > 0 && (
        <Section title={`Needs your decision (${pendingDecision.length})`} hint="I will do this myself — or assign to an employee">
          <WorkTable rows={pendingDecision} showAssignee={false} />
        </Section>
      )}
      {review && review.rows.length > 0 && (
        <Section title={`Awaiting review (${review.total})`} href="/work?status=submitted"><WorkTable rows={review.rows} /></Section>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className={head ? "xl:col-span-2" : "xl:col-span-3"}>
          <Section title={admin ? "Live work monitoring" : head ? "Department queue" : "My work"} href="/work">
            {admin || head ? <WorkTable rows={live.rows} />
              : live.rows.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                  {live.rows.map((w) => <WorkCard key={w.id} work={w} showAssignee={false} showAction />)}
                </div>
              ) : <EmptyState icon={Inbox} title="No active work right now." hint="New assignments appear here instantly." />}
          </Section>
        </div>
        {head && <WorkloadBoard rows={workload} />}
      </div>
    </div>
  );
}

function Section({ title, hint, href, children }: { title: string; hint?: string; href?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div><h2 className="text-sm font-semibold">{title}</h2>{hint && <p className="text-[11px] text-text-muted">{hint}</p>}</div>
        {href && <Link href={href} className="text-xs text-accent hover:underline">View all</Link>}
      </div>
      {children}
    </div>
  );
}
