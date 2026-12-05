import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { AUTH_EMAIL_DOMAIN } from "@/lib/config";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Customers register themselves. Only this server route (service role) creates the login, so Supabase's public
// "Allow new users to sign up" can stay OFF and nobody can self-create an EMPLOYEE account.
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (b.website) return NextResponse.json({ ok: true });            // honeypot: bots fill hidden fields

  const fullName = String(b.fullName ?? "").trim();
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const company = String(b.company ?? "").trim() || null;
  const phone = String(b.phone ?? "").trim() || null;

  if (fullName.length < 2 || fullName.length > 100) return NextResponse.json({ error: "Please enter your full name." }, { status: 400 });
  if (!EMAIL_RE.test(email) || email.length > 160) return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
  if (email.endsWith(`@${AUTH_EMAIL_DOMAIN}`)) return NextResponse.json({ error: "Please use your own email address." }, { status: 400 });
  if (password.length < 8 || password.length > 72) return NextResponse.json({ error: "Password must be 8 to 72 characters." }, { status: 400 });

  const admin = createServiceRoleClient();
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { account_type: "customer" },
  });
  if (authErr || !created.user) {
    const exists = /already|registered|exists/i.test(authErr?.message ?? "");
    return NextResponse.json({ error: exists ? "An account with this email already exists. Please sign in." : "Could not create your account. Please try again." }, { status: exists ? 409 : 400 });
  }

  const { error: dbErr } = await admin.from("customers").insert({
    auth_user_id: created.user.id, full_name: fullName, company, email, phone,
  });
  if (dbErr) {
    await admin.auth.admin.deleteUser(created.user.id);              // never leave a login without a customer record
    return NextResponse.json({ error: "Could not create your account. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
