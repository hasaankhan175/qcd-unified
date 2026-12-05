import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { AUTH_EMAIL_DOMAIN } from "@/lib/config";
import { USERNAME_RE, isRole, requireAdmin, validateRoleDepartment } from "@/lib/admin-api";

// Only this server route (service role) can create login accounts, so Admin never needs the Supabase dashboard.
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const b = await req.json().catch(() => ({}));

  const username = String(b.username ?? "").trim().toLowerCase();
  const password = String(b.temporaryPassword ?? "");
  if (!b.fullName?.trim() || !b.displayName?.trim()) return NextResponse.json({ error: "Full name and display name are required." }, { status: 400 });
  if (!USERNAME_RE.test(username)) return NextResponse.json({ error: "Username must be 3–32 characters: letters, numbers, dot, dash or underscore." }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "Temporary password must be at least 8 characters." }, { status: 400 });
  if (!isRole(b.role)) return NextResponse.json({ error: "Choose a valid role." }, { status: 400 });
  const deptErr = await validateRoleDepartment(b.role, b.departmentId || null);
  if (deptErr) return NextResponse.json({ error: deptErr }, { status: 400 });

  const admin = createServiceRoleClient();
  const { data: dup } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (dup) return NextResponse.json({ error: "That username is already taken." }, { status: 409 });

  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: `${username}@${AUTH_EMAIL_DOMAIN}`, password, email_confirm: true,
  });
  if (authErr || !created.user) return NextResponse.json({ error: "Could not create the login account. Try a different username." }, { status: 400 });

  const { data: profile, error: profErr } = await admin.from("profiles").insert({
    auth_user_id: created.user.id, employee_id: b.employeeId?.trim() || null, full_name: b.fullName.trim(),
    display_name: b.displayName.trim(), username, role: b.role, department_id: b.role === "admin" || b.role === "salesperson" ? null : b.departmentId,
    joining_date: b.joiningDate || null, phone: b.phone?.trim() || null, email: b.email?.trim() || null,
    status: "active", must_change_password: true, created_by: auth.me.id,
  }).select().single();

  if (profErr) {
    await admin.auth.admin.deleteUser(created.user.id);   // no orphaned login accounts
    const msg = /employee_id/.test(profErr.message) ? "That Employee ID is already used." : "Could not save the employee. Please try again.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  await admin.from("audit_logs").insert({ user_id: auth.me.id, action: "create_employee", entity_type: "profile", entity_id: profile.id, metadata: { username, role: b.role } });
  return NextResponse.json({ profileId: profile.id, username, temporaryPassword: password });
}
