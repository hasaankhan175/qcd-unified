import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { createServerSupabase } from "@/lib/supabase/server";
import { getWorkload } from "@/lib/data";
import { isAdmin, isManager } from "@/lib/permissions";
import { cleanSearch } from "@/lib/utils";
import { EmployeeCard } from "@/components/employees/EmployeeCard";
import { EmployeesToolbar } from "@/components/employees/EmployeesToolbar";
import { WorkloadBoard } from "@/components/employees/WorkloadBoard";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/ui/Pagination";
import { Users } from "lucide-react";
import type { Department, Profile } from "@/lib/database.types";

const SIZE = 24;
type SP = Record<string, string | undefined>;

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const me = await getCurrentProfile();
  if (!isManager(me.role)) redirect("/dashboard");
  const supabase = await createServerSupabase();
  const page = Math.max(1, Number(sp.page) || 1);

  let q = supabase.from("profiles").select("*", { count: "estimated" });
  if (sp.role) q = q.eq("role", sp.role);
  if (sp.dept && isAdmin(me.role)) q = q.eq("department_id", sp.dept);
  if (sp.status) q = q.eq("status", sp.status);
  const term = cleanSearch(sp.q ?? "");
  if (term) q = q.or(`display_name.ilike.%${term}%,full_name.ilike.%${term}%,username.ilike.%${term}%,employee_id.ilike.%${term}%`);

  const [list, depts] = await Promise.all([
    q.order("display_name").range((page - 1) * SIZE, page * SIZE - 1),
    supabase.from("departments").select("*").eq("active", true),
  ]);
  const departments = (depts.data as Department[]) ?? [];
  const boards = await Promise.all((isAdmin(me.role) ? departments : departments.filter((d) => d.id === me.department_id)).map(async (d) => ({ d, rows: await getWorkload(d.id) })));
  const deptName = (id: string | null) => departments.find((d) => d.id === id)?.name.replace(" Department", "");
  const people = (list.data as Profile[]) ?? [];

  return (
    <div className="space-y-5">
      <div><h1 className="text-lg font-semibold">Employees</h1><p className="text-xs text-text-secondary">{(list.count ?? people.length).toLocaleString()} people</p></div>
      <div className="grid gap-4 lg:grid-cols-2">{boards.map(({ d, rows }) => <WorkloadBoard key={d.id} rows={rows} title={`${d.name} workload`} />)}</div>
      <EmployeesToolbar departments={departments} canCreate={isAdmin(me.role)} isAdmin={isAdmin(me.role)} />
      {!people.length ? <EmptyState icon={Users} title="No employees found." hint="Try a different search or filter." /> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {people.map((p) => <EmployeeCard key={p.id} profile={p} deptName={deptName(p.department_id)} />)}
        </div>
      )}
      <Pagination total={list.count ?? people.length} page={page} pageSize={SIZE} />
    </div>
  );
}
