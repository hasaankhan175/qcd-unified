import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/admin-api";

export async function POST(req: Request) {
  const auth = await requireAdmin();
  if ("error" in auth) return auth.error;
  const { profileId, newPassword } = await req.json().catch(() => ({}));
  if (typeof newPassword !== "string" || newPassword.length < 8) return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });

  const admin = createServiceRoleClient();
  const { data: target } = await admin.from("profiles").select("auth_user_id, username").eq("id", profileId).maybeSingle();
  if (!target) return NextResponse.json({ error: "Employee not found." }, { status: 404 });
  const { error } = await admin.auth.admin.updateUserById(target.auth_user_id, { password: newPassword });
  if (error) return NextResponse.json({ error: "Could not reset the password." }, { status: 400 });
  await admin.from("profiles").update({ must_change_password: true }).eq("id", profileId);
  await admin.from("audit_logs").insert({ user_id: auth.me.id, action: "reset_password", entity_type: "profile", entity_id: profileId });
  return NextResponse.json({ username: target.username, temporaryPassword: newPassword });
}
