import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-api";

// Disabling an employee ALSO bans their login, so an open session stops working immediately.
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { profileId, status } = await req.json().catch(() => ({}));
  if (!["active", "inactive", "suspended"].includes(status)) return NextResponse.json({ error: "Invalid status." }, { status: 400 });
  if (profileId === auth.me.id && status !== "active") return NextResponse.json({ error: "You cannot disable your own account." }, { status: 400 });

  const admin = createServiceRoleClient();
  const { data: target } = await admin.from("profiles").select("auth_user_id").eq("id", profileId).maybeSingle();
  if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  const { error } = await admin.from("profiles").update({ status }).eq("id", profileId);
  if (error) return NextResponse.json({ error: "Could not change the status." }, { status: 400 });
  await admin.auth.admin.updateUserById(target.auth_user_id, { ban_duration: status === "active" ? "none" : "876000h" });
  await admin.from("audit_logs").insert({ user_id: auth.me.id, action: "set_employee_status", entity_type: "profile", entity_id: profileId, new_value: { status } });
  return NextResponse.json({ success: true });
}
