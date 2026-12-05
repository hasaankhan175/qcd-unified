import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isRole, requireAdmin, validateRoleDepartment } from "@/lib/admin-api";

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const b = await req.json().catch(() => ({}));
  if (!b.profileId) return NextResponse.json({ error: "Missing employee." }, { status: 400 });

  const admin = createServiceRoleClient();
  const { data: target } = await admin.from("profiles").select("*").eq("id", b.profileId).maybeSingle();
  if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });

  const patch: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined) patch[k] = v; };
  if (b.fullName !== undefined) { if (!String(b.fullName).trim()) return NextResponse.json({ error: "Full name is required." }, { status: 400 }); set("full_name", String(b.fullName).trim()); }
  if (b.displayName !== undefined) { if (!String(b.displayName).trim()) return NextResponse.json({ error: "Display name is required." }, { status: 400 }); set("display_name", String(b.displayName).trim()); }
  set("employee_id", b.employeeId === undefined ? undefined : String(b.employeeId).trim() || null);
  set("phone", b.phone === undefined ? undefined : String(b.phone).trim() || null);
  set("email", b.email === undefined ? undefined : String(b.email).trim() || null);
  set("joining_date", b.joiningDate === undefined ? undefined : b.joiningDate || null);
  set("avatar_url", b.avatarUrl);

  if (b.role !== undefined || b.departmentId !== undefined) {
    const role = b.role ?? target.role;
    if (!isRole(role)) return NextResponse.json({ error: "Choose a valid role." }, { status: 400 });
    if (target.id === auth.me.id && role !== "admin") return NextResponse.json({ error: "You cannot remove your own Admin role." }, { status: 400 });
    const dept = role === "admin" || role === "salesperson" ? null : b.departmentId ?? target.department_id;
    const err = await validateRoleDepartment(role, dept);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    set("role", role); set("department_id", dept);
  }
  const { error } = await admin.from("profiles").update(patch).eq("id", b.profileId);
  if (error) return NextResponse.json({ error: /employee_id/.test(error.message) ? "That Employee ID is already used." : "Could not save changes." }, { status: 400 });
  await admin.from("audit_logs").insert({ user_id: auth.me.id, action: "update_employee", entity_type: "profile", entity_id: b.profileId, metadata: { fields: Object.keys(patch) } });
  return NextResponse.json({ success: true });
}
