import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { queryWork } from "@/lib/data";
import { isAdmin, isEmployee, isManager } from "@/lib/permissions";
import { WorkListClient } from "@/components/work/WorkListClient";
import { AssignWorkButton } from "@/components/work/WorkPageClient";
import { LiveRefresh } from "@/components/layout/LiveRefresh";
import type { Department } from "@/lib/database.types";

type SP = Record<string, string | undefined>;

export default async function WorkPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (me.role === "salesperson") redirect("/orders");
  const admin = isAdmin(me.role), employee = isEmployee(me.role), manager = isManager(me.role);
  const supabase = await createServerSupabase();

  const sort = sp.sort ?? (employee ? "priority" : "newest");
  const [{ rows, total }, depts, people, managers, counts] = await Promise.all([
    queryWork(me, {
      q: sp.q, status: sp.status, priority: sp.priority, department: sp.department, assignee: sp.assignee, assignedBy: sp.assignedBy,
      workType: sp.workType, from: sp.from, to: sp.to, deadline: sp.deadline, revisions: sp.revisions, deleted: sp.deleted === "1",
      queue: employee ? sp.queue : undefined, sort, page: Number(sp.page) || 1,
    }),
    manager ? supabase.from("departments").select("*").eq("active", true) : Promise.resolve({ data: [] }),
    manager ? supabase.from("profiles").select("id,display_name").in("role", ["vector_artist", "digitizer", "head_vector", "head_digitizing"]).eq("status", "active").order("display_name").limit(500) : Promise.resolve({ data: [] }),
    manager ? supabase.from("profiles").select("id,display_name").in("role", ["admin", "head_vector", "head_digitizing"]).eq("status", "active").order("display_name") : Promise.resolve({ data: [] }),
    employee ? supabase.rpc("get_my_queue_counts") : Promise.resolve({ data: null }),
  ]);

  const source = admin ? [{ table: "work_orders" }]
    : manager ? [{ table: "work_orders", filter: `department_id=eq.${me.department_id}` }]
    : [{ table: "work_orders", filter: `current_assignee=eq.${me.id}` }];

  return (
    <div className="space-y-4">
      <LiveRefresh channel="worklist" sources={source} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{employee ? "My Queue" : "All Work"}</h1>
          <p className="text-xs text-text-secondary">{total.toLocaleString()} order{total === 1 ? "" : "s"}{sp.deleted === "1" ? " · showing deleted work" : ""}</p>
        </div>
        {manager && <AssignWorkButton profile={me} departments={(depts.data as Department[]) ?? []} />}
      </div>
      <WorkListClient rows={rows} total={total} page={Number(sp.page) || 1} isEmployee={employee} isAdmin={admin}
        departments={(depts.data as Department[]) ?? []} people={(people.data as any[]) ?? []} managers={(managers.data as any[]) ?? []}
        queueCounts={(counts.data as Record<string, number>) ?? undefined} />
    </div>
  );
}
